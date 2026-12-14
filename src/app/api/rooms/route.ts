import { NextRequest, NextResponse } from 'next/server';
import { sql, ensureDatabaseSchema } from '@/lib/db';
import { hashPassword, isValidPassword, MIN_PASSWORD_LENGTH, publicRoom, setAdminCookie } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const body = await req.json();
    const { name, join_code, layout_config, password } = body;

    if (!name || !join_code) {
      return NextResponse.json({ error: 'Name and join_code are required' }, { status: 400 });
    }

    if (!isValidPassword(password)) {
      return NextResponse.json({ error: `รหัสผ่านต้องมีอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร` }, { status: 400 });
    }
    const passwordHash = hashPassword(password);

    const layoutJson = JSON.stringify(layout_config || []);

    const rows = await sql`
      INSERT INTO rooms (name, join_code, layout_config, admin_password_hash)
      VALUES (${name}, ${join_code}, ${layoutJson}::jsonb, ${passwordHash})
      RETURNING *
    `;

    const res = NextResponse.json(publicRoom(rows[0]));
    setAdminCookie(res, rows[0].id, passwordHash);
    return res;
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error creating room' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const joinCode = searchParams.get('join_code');

    if (id) {
      const rows = await sql`SELECT * FROM rooms WHERE id = ${id}`;
      return NextResponse.json(publicRoom(rows[0]));
    }

    if (joinCode) {
      const rows = await sql`SELECT * FROM rooms WHERE join_code = ${joinCode.toUpperCase()}`;
      return NextResponse.json(publicRoom(rows[0]));
    }

    // ไม่เปิดให้ดึงรายการห้องทั้งหมด (จะเผยรหัสเข้าร่วมของทุกห้อง)
    return NextResponse.json({ error: 'id or join_code is required' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error fetching rooms' }, { status: 500 });
  }
}
