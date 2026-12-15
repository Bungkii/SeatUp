import { NextRequest, NextResponse } from 'next/server';
import { sql, ensureDatabaseSchema } from '@/lib/db';
import { isAdmin, publicRoom, unauthorized } from '@/lib/auth';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseSchema();
    const { id } = await params;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    let rows;
    if (uuidRegex.test(id)) {
      rows = await sql`SELECT * FROM rooms WHERE id = ${id}`;
    } else {
      rows = await sql`SELECT * FROM rooms WHERE join_code = ${id.toUpperCase()}`;
    }

    return NextResponse.json(publicRoom(rows[0]));
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error fetching room' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseSchema();
    const { id } = await params;
    if (!(await isAdmin(req, id))) return unauthorized();
    const body = await req.json();

    if ('layout_config' in body) {
      const layoutJson = JSON.stringify(body.layout_config);

      // เปลี่ยนชื่อโต๊ะที่มีผู้จอง: ย้ายการจองตามชื่อใหม่ในธุรกรรมเดียวกับการบันทึกผัง
      const renames = (Array.isArray(body.renames) ? body.renames : [])
        .filter((r: any) => typeof r?.from === 'string' && typeof r?.to === 'string' && r.from !== r.to);
      if (renames.length > 0) {
        const labels = (body.layout_config as any[]).map((d) => d.label);
        if (new Set(labels).size !== labels.length) {
          return NextResponse.json({ error: 'ชื่อโต๊ะซ้ำกันในผัง' }, { status: 400 });
        }
        const results = await sql.transaction([
          sql`UPDATE rooms SET layout_config = ${layoutJson}::jsonb WHERE id = ${id} RETURNING *`,
          ...renames.map((r: any) => sql`UPDATE bookings SET desk_id = ${r.to} WHERE room_id = ${id} AND desk_id = ${r.from}`),
        ]);
        return NextResponse.json(publicRoom((results[0] as any[])[0]));
      }

      const rows = await sql`
        UPDATE rooms 
        SET layout_config = ${layoutJson}::jsonb 
        WHERE id = ${id}
        RETURNING *
      `;
      return NextResponse.json(publicRoom(rows[0]));
    }

    if ('start_time' in body || 'end_time' in body) {
      const startTime = body.start_time || null;
      const endTime = body.end_time || null;
      const rows = await sql`
        UPDATE rooms 
        SET start_time = ${startTime}, end_time = ${endTime} 
        WHERE id = ${id}
        RETURNING *
      `;
      return NextResponse.json(publicRoom(rows[0]));
    }

    return NextResponse.json({ error: 'No valid update fields provided' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error updating room' }, { status: 500 });
  }
}
