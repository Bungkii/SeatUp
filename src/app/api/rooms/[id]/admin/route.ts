import { NextRequest, NextResponse } from 'next/server';
import { sql, ensureDatabaseSchema } from '@/lib/db';
import { hashPassword, isValidPassword, MIN_PASSWORD_LENGTH, setAdminCookie, verifyPassword } from '@/lib/auth';

// บอกว่าห้องนี้ตั้งรหัสจัดการแล้วหรือยัง
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseSchema();
    const { id } = await params;
    const [room] = await sql`SELECT admin_password_hash FROM rooms WHERE id = ${id}`;
    if (!room) return NextResponse.json({ error: 'ไม่พบห้องนี้' }, { status: 404 });
    return NextResponse.json({ hasPassword: !!room.admin_password_hash });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error checking admin' }, { status: 500 });
  }
}

// เข้าสู่ระบบจัดการ (ห้องที่ยังไม่มีรหัส จะตั้งรหัสจากครั้งแรกนี้)
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseSchema();
    const { id } = await params;
    const { password } = await req.json();
    const [room] = await sql`SELECT id, admin_password_hash FROM rooms WHERE id = ${id}`;
    if (!room) return NextResponse.json({ error: 'ไม่พบห้องนี้' }, { status: 404 });

    let hash: string = room.admin_password_hash;
    if (!hash) {
      if (!isValidPassword(password)) {
        return NextResponse.json({ error: `รหัสผ่านต้องมีอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร` }, { status: 400 });
      }
      hash = hashPassword(password);
      const updated = await sql`
        UPDATE rooms SET admin_password_hash = ${hash}
        WHERE id = ${id} AND admin_password_hash IS NULL
        RETURNING id
      `;
      if (updated.length === 0) {
        return NextResponse.json({ error: 'ห้องนี้ถูกตั้งรหัสไปแล้ว กรุณาลองใหม่' }, { status: 409 });
      }
    } else if (typeof password !== 'string' || !verifyPassword(password, hash)) {
      await new Promise((r) => setTimeout(r, 800)); // หน่วงการเดารหัส
      return NextResponse.json({ error: 'รหัสผ่านไม่ถูกต้อง' }, { status: 401 });
    }

    const res = NextResponse.json({ success: true });
    setAdminCookie(res, room.id, hash);
    return res;
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error signing in' }, { status: 500 });
  }
}
