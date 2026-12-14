import { NextRequest, NextResponse } from 'next/server';
import { sql, ensureDatabaseSchema } from '@/lib/db';
import { QUEUE_ACTIVE_SECONDS, QUEUE_IDLE_SECONDS, QUEUE_SLOTS } from '@/lib/queue';

// เข้าคิว / ต่ออายุคิว: หน้าจองเรียกซ้ำเป็นระยะ แล้วได้ลำดับและสิทธิ์เข้าจองกลับไป
export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const { room_id, user_name, student_id } = await req.json();
    const studentId = String(student_id || '').trim();

    if (!room_id || !user_name || !studentId) {
      return NextResponse.json({ error: 'room_id, user_name and student_id are required' }, { status: 400 });
    }

    const [room] = await sql`SELECT start_time FROM rooms WHERE id = ${room_id}`;
    if (!room) return NextResponse.json({ error: 'ไม่พบห้องนี้' }, { status: 404 });

    // ล้างคนที่ปิดหน้าไปแล้ว และคนที่ถือสิทธิ์เกินเวลา
    await sql`
      DELETE FROM room_queues
      WHERE room_id = ${room_id}
        AND (last_seen < NOW() - make_interval(secs => ${QUEUE_IDLE_SECONDS})
          OR admitted_at < NOW() - make_interval(secs => ${QUEUE_ACTIVE_SECONDS}))
    `;

    const [entry] = await sql`
      INSERT INTO room_queues (room_id, user_name, student_id)
      VALUES (${room_id}, ${user_name}, ${studentId})
      ON CONFLICT (room_id, student_id) WHERE student_id IS NOT NULL
      DO UPDATE SET last_seen = NOW(), user_name = EXCLUDED.user_name
      RETURNING id, admitted_at
    `;

    // เทียบเวลาในฐานข้อมูลโดยตรง เพื่อไม่ให้ความละเอียดเวลาหายระหว่างทาง
    const [ahead] = await sql`
      SELECT COUNT(*)::int AS count
      FROM room_queues q, room_queues me
      WHERE me.id = ${entry.id} AND q.room_id = me.room_id
        AND (q.created_at, q.id) < (me.created_at, me.id)
    `;
    const rank = ahead.count + 1;

    const opened = !room.start_time || Date.now() >= new Date(room.start_time).getTime();
    const active = !!entry.admitted_at || (opened && rank <= QUEUE_SLOTS);
    if (active && !entry.admitted_at) {
      await sql`UPDATE room_queues SET admitted_at = NOW() WHERE id = ${entry.id}`;
    }

    return NextResponse.json({ rank, active });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error joining queue' }, { status: 500 });
  }
}

// ออกจากคิว (เมื่อจองสำเร็จ)
export async function DELETE(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const { searchParams } = new URL(req.url);
    const roomId = searchParams.get('roomId');
    const studentId = searchParams.get('studentId');

    if (!roomId || !studentId) {
      return NextResponse.json({ error: 'roomId and studentId are required' }, { status: 400 });
    }

    await sql`DELETE FROM room_queues WHERE room_id = ${roomId} AND student_id = ${studentId}`;
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error leaving queue' }, { status: 500 });
  }
}
