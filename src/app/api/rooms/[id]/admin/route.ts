import { NextRequest, NextResponse } from 'next/server';
import { sql, ensureDatabaseSchema } from '@/lib/db';
import { DEFAULT_ADMIN_PASSWORD, hashPassword, isAdmin, isValidPassword, MIN_PASSWORD_LENGTH, sessionKey, setAdminCookie, unauthorized, verifyPassword } from '@/lib/auth';

// เข้าสู่ระบบจัดการ (ห้องที่ยังไม่ตั้งรหัส ใช้ ADMIN)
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

    const hash: string | null = room.admin_password_hash;
    const ok = typeof password === 'string' && (hash
      ? verifyPassword(password, hash)
      : password.toUpperCase() === DEFAULT_ADMIN_PASSWORD);
    if (!ok) {
      await new Promise((r) => setTimeout(r, 800)); // หน่วงการเดารหัส
      return NextResponse.json({ error: 'รหัสผ่านไม่ถูกต้อง' }, { status: 401 });
    }

    const res = NextResponse.json({ success: true });
    setAdminCookie(res, room.id, sessionKey(hash));
    return res;
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error signing in' }, { status: 500 });
  }
}

// ตั้ง / เปลี่ยนรหัสจัดการ (ต้องเข้าสู่ระบบอยู่)
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseSchema();
    const { id } = await params;
    if (!(await isAdmin(req, id))) return unauthorized();
    const { password } = await req.json();
    if (!isValidPassword(password) || password.toUpperCase() === DEFAULT_ADMIN_PASSWORD) {
      return NextResponse.json({ error: `รหัสผ่านต้องมีอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร` }, { status: 400 });
    }
    const hash = hashPassword(password);
    await sql`UPDATE rooms SET admin_password_hash = ${hash} WHERE id = ${id}`;

    const res = NextResponse.json({ success: true });
    setAdminCookie(res, id, hash);
    return res;
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error changing password' }, { status: 500 });
  }
}
