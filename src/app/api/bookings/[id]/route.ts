import { NextRequest, NextResponse } from 'next/server';
import { sql, ensureDatabaseSchema } from '@/lib/db';
import { isAdmin, unauthorized } from '@/lib/auth';

async function canManage(req: NextRequest, bookingId: string) {
  const [booking] = await sql`SELECT room_id FROM bookings WHERE id = ${bookingId}`;
  return !!booking && isAdmin(req, booking.room_id);
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseSchema();
    const { id } = await params;
    if (!(await canManage(req, id))) return unauthorized();
    await sql`DELETE FROM bookings WHERE id = ${id}`;
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error deleting booking' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseSchema();
    const { id } = await params;
    if (!(await canManage(req, id))) return unauthorized();
    const body = await req.json();

    // ย้ายที่นั่งของผู้ที่จองแล้ว
    if (body.desk_id !== undefined) {
      const deskId = String(body.desk_id).trim();
      const [booking] = await sql`SELECT room_id FROM bookings WHERE id = ${id}`;
      const [room] = await sql`SELECT layout_config FROM rooms WHERE id = ${booking.room_id}`;
      const desk = (room?.layout_config || []).find((d: any) => d.label === deskId);
      if (!desk || desk.isObject || desk.isReserved) {
        return NextResponse.json({ error: 'ไม่สามารถย้ายไปที่นั่งนี้ได้' }, { status: 400 });
      }
      try {
        const moved = await sql`
          UPDATE bookings SET desk_id = ${deskId}
          WHERE id = ${id}
            AND NOT EXISTS (SELECT 1 FROM bookings WHERE room_id = ${booking.room_id} AND desk_id = ${deskId})
          RETURNING *
        `;
        if (moved.length === 0) {
          return NextResponse.json({ error: 'ที่นั่งนี้มีผู้จองแล้ว' }, { status: 409 });
        }
        return NextResponse.json(moved[0]);
      } catch (e: any) {
        if (e.code === '23505') return NextResponse.json({ error: 'ที่นั่งนี้มีผู้จองแล้ว' }, { status: 409 });
        throw e;
      }
    }

    const { confirmation_name } = body;

    const rows = await sql`
      UPDATE bookings 
      SET confirmation_name = ${confirmation_name} 
      WHERE id = ${id} 
      RETURNING *
    `;

    return NextResponse.json(rows[0] || null);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error updating booking' }, { status: 500 });
  }
}
