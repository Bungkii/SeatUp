import { NextRequest, NextResponse } from 'next/server';
import { sql, ensureDatabaseSchema } from '@/lib/db';
import { isAdmin, unauthorized } from '@/lib/auth';
import { QUEUE_ACTIVE_SECONDS } from '@/lib/queue';

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const { searchParams } = new URL(req.url);
    const roomId = searchParams.get('roomId');

    if (!roomId) {
      return NextResponse.json({ error: 'roomId parameter is required' }, { status: 400 });
    }

    // detail=1 (หน้าแอดมิน) แนบรหัสนักเรียนและข้อมูลนักเรียน
    // หน้าผู้จองทั่วไปจะไม่ได้รับรหัสนักเรียน เพื่อไม่ให้ข้อมูลส่วนตัวรั่ว
    const detail = searchParams.get('detail') === '1';

    if (detail && !(await isAdmin(req, roomId))) return unauthorized();

    const rows = detail
      ? await sql`
          SELECT b.id, b.room_id, b.desk_id, b.user_name, b.created_at, b.confirmation_name,
                 b.student_id, s.full_name AS student_full_name, s.class_name AS student_class,
                 s.student_no, s.nickname AS student_nickname
          FROM bookings b
          LEFT JOIN students s ON s.room_id = b.room_id AND s.student_id = b.student_id
          WHERE b.room_id = ${roomId}
          ORDER BY b.created_at DESC
        `
      : await sql`
          SELECT id, room_id, desk_id, user_name, created_at, confirmation_name
          FROM bookings
          WHERE room_id = ${roomId}
          ORDER BY created_at DESC
        `;

    return NextResponse.json(rows);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error fetching bookings' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const body = await req.json();
    const { room_id, desk_id } = body;
    let user_name: string = body.user_name;
    const student_id: string = String(body.student_id || '').trim();

    if (!room_id || !desk_id || !user_name) {
      return NextResponse.json({ error: 'room_id, desk_id, and user_name are required' }, { status: 400 });
    }
    if (!student_id) {
      return NextResponse.json({ error: 'กรุณากรอกรหัสประจำตัว' }, { status: 400 });
    }

    // ผูกกับข้อมูลนักเรียน: ถ้ามีทะเบียนนักเรียน ต้องมีรหัสนี้อยู่ในทะเบียน และใช้ชื่อจากทะเบียน
    // ต้องถึงคิวก่อนจึงจองได้
    const turn = await sql`
      SELECT 1 FROM room_queues
      WHERE room_id = ${room_id} AND student_id = ${student_id}
        AND admitted_at > NOW() - make_interval(secs => ${QUEUE_ACTIVE_SECONDS})
    `;
    if (turn.length === 0) {
      return NextResponse.json({ error: 'ยังไม่ถึงคิวของคุณ หรือหมดเวลาจองแล้ว กรุณารอคิวใหม่' }, { status: 403 });
    }

    // โต๊ะที่แอดมินล็อกว่าจองแล้ว หรือเป็นสิ่งของ จองไม่ได้
    const layoutRows = await sql`SELECT layout_config FROM rooms WHERE id = ${room_id}`;
    const desk = (layoutRows[0]?.layout_config || []).find((d: any) => d.label === desk_id);
    if (desk?.isReserved || desk?.isObject) {
      return NextResponse.json({ code: '23505', error: 'ที่นั่งนี้ถูกจองไปแล้ว กรุณาเลือกที่นั่งอื่น' }, { status: 409 });
    }

    // ทะเบียนแยกตามห้อง: แต่ละห้องเพิ่มรายชื่อของตัวเอง ห้องที่ไม่มีทะเบียนก็จองได้ตามปกติ
    const registry = await sql`SELECT 1 FROM students WHERE room_id = ${room_id} LIMIT 1`;
    if (registry.length > 0) {
      const found = await sql`SELECT full_name FROM students WHERE room_id = ${room_id} AND student_id = ${student_id}`;
      if (found.length === 0) {
        return NextResponse.json({ error: 'ไม่พบรหัสประจำตัวนี้ในระบบ กรุณาตรวจสอบอีกครั้ง' }, { status: 404 });
      }
      user_name = found[0].full_name;
    }

    // Check if user already booked in this room (ทั้งตามรหัสประจำตัวและชื่อ)
    const existingUserBookings = await sql`
      SELECT id FROM bookings 
      WHERE room_id = ${room_id} 
      AND (student_id = ${student_id} OR LOWER(TRIM(user_name)) = LOWER(TRIM(${user_name})))
    `;

    if (existingUserBookings.length > 0) {
      return NextResponse.json({ error: '1 ท่านสามารถจองได้เพียง 1 ที่นั่งเท่านั้น' }, { status: 400 });
    }

    // Check if desk is already taken
    const existingDeskBookings = await sql`
      SELECT id FROM bookings 
      WHERE room_id = ${room_id} AND desk_id = ${desk_id}
    `;

    if (existingDeskBookings.length > 0) {
      return NextResponse.json({ code: '23505', error: 'ที่นั่งนี้ถูกจองไปแล้ว กรุณาเลือกที่นั่งอื่น' }, { status: 409 });
    }

    const rows = await sql`
      INSERT INTO bookings (room_id, desk_id, user_name, student_id)
      VALUES (${room_id}, ${desk_id}, ${user_name}, ${student_id})
      RETURNING *
    `;

    return NextResponse.json(rows[0]);
  } catch (error: any) {
    if (error.message?.includes('unique') || error.code === '23505') {
      return NextResponse.json({ code: '23505', error: 'ที่นั่งนี้ถูกจองตัดหน้าไปแล้ว กรุณาเลือกที่นั่งอื่น' }, { status: 409 });
    }
    return NextResponse.json({ error: error.message || 'Error creating booking' }, { status: 500 });
  }
}
