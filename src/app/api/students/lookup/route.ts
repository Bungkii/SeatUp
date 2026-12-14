import { NextRequest, NextResponse } from 'next/server';
import { sql, ensureDatabaseSchema } from '@/lib/db';

// ค้นหาด้วยเลขประจำตัว: คืนชื่อจากทะเบียน และที่นั่งที่จองไว้แล้ว (ถ้ามี) ของห้องนั้น
export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const { searchParams } = new URL(req.url);
    const roomId = searchParams.get('roomId');
    const studentId = (searchParams.get('studentId') || '').trim();
    if (!roomId || !studentId) {
      return NextResponse.json({ error: 'roomId and studentId are required' }, { status: 400 });
    }

    const [student] = await sql`
      SELECT full_name FROM students WHERE room_id = ${roomId} AND student_id = ${studentId}
    `;
    const [booking] = await sql`
      SELECT desk_id, user_name FROM bookings WHERE room_id = ${roomId} AND student_id = ${studentId}
    `;

    const registry = await sql`SELECT 1 FROM students WHERE room_id = ${roomId} LIMIT 1`;

    return NextResponse.json({
      hasRegistry: registry.length > 0,
      fullName: student?.full_name ?? booking?.user_name ?? null,
      deskId: booking?.desk_id ?? null,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error looking up student' }, { status: 500 });
  }
}
