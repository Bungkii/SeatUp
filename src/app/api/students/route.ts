import { NextRequest, NextResponse } from 'next/server';
import { sql, ensureDatabaseSchema } from '@/lib/db';
import { isAdmin, unauthorized } from '@/lib/auth';

const MAX_ROWS = 5000;

// จำนวนนักเรียนในทะเบียน (ไม่ส่งข้อมูลรายคน เพื่อความเป็นส่วนตัว)
export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const roomId = new URL(req.url).searchParams.get('roomId');
    if (!roomId) return NextResponse.json({ error: 'roomId parameter is required' }, { status: 400 });
    const rows = await sql`SELECT COUNT(*)::int AS count FROM students WHERE room_id = ${roomId}`;
    return NextResponse.json({ count: rows[0].count });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error fetching students' }, { status: 500 });
  }
}

// นำเข้า/อัปเดตรายชื่อนักเรียนแบบกลุ่ม แยกตามห้อง (upsert ตาม room_id + student_id)
export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const body = await req.json();
    const roomId = body?.room_id;
    const input = Array.isArray(body?.students) ? body.students : null;
    if (!roomId || !input) {
      return NextResponse.json({ error: 'room_id and students array are required' }, { status: 400 });
    }
    const room = await sql`SELECT 1 FROM rooms WHERE id = ${roomId}`;
    if (room.length === 0) {
      return NextResponse.json({ error: 'ไม่พบห้องนี้' }, { status: 404 });
    }
    if (!(await isAdmin(req, roomId))) return unauthorized();
    if (input.length > MAX_ROWS) {
      return NextResponse.json({ error: `นำเข้าได้ครั้งละไม่เกิน ${MAX_ROWS} รายการ` }, { status: 400 });
    }

    // ทำความสะอาดและตัดรหัสซ้ำ (ตัวหลังสุดชนะ)
    const map = new Map<string, { name: string; cls: string | null; no: string | null; nick: string | null }>();
    let skipped = 0;
    for (const s of input) {
      const id = String(s?.student_id ?? '').trim();
      const name = String(s?.full_name ?? '').trim();
      const cls = String(s?.class_name ?? '').trim();
      const no = String(s?.student_no ?? '').trim();
      const nick = String(s?.nickname ?? '').trim();
      if (!id || !name || id.length > 50 || name.length > 200) {
        skipped++;
        continue;
      }
      map.set(id, { name, cls: cls || null, no: no || null, nick: nick || null });
    }

    if (map.size === 0) {
      return NextResponse.json({ error: 'ไม่พบแถวข้อมูลที่ใช้ได้ (ต้องมีรหัสและชื่อ)' }, { status: 400 });
    }

    const ids = [...map.keys()];
    const names = ids.map((i) => map.get(i)!.name);
    const classes = ids.map((i) => map.get(i)!.cls);
    const numbers = ids.map((i) => map.get(i)!.no);
    const nicknames = ids.map((i) => map.get(i)!.nick);

    await sql`
      INSERT INTO students (room_id, student_id, full_name, class_name, student_no, nickname)
      SELECT ${roomId}::uuid, t.student_id, t.full_name, t.class_name, t.student_no, t.nickname
      FROM unnest(${ids}::text[], ${names}::text[], ${classes}::text[], ${numbers}::text[], ${nicknames}::text[])
        AS t(student_id, full_name, class_name, student_no, nickname)
      ON CONFLICT (room_id, student_id) DO UPDATE
        SET full_name = EXCLUDED.full_name,
            class_name = COALESCE(EXCLUDED.class_name, students.class_name),
            student_no = EXCLUDED.student_no,
            nickname = EXCLUDED.nickname
    `;

    return NextResponse.json({ imported: ids.length, skipped });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error importing students' }, { status: 500 });
  }
}
