import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';

export const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 100;
const SESSION_SECONDS = 60 * 60 * 12; // 12 ชั่วโมง

export function isValidPassword(password: unknown): password is string {
  return typeof password === 'string'
    && password.length >= MIN_PASSWORD_LENGTH
    && password.length <= MAX_PASSWORD_LENGTH;
}

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  return safeEqual(scryptSync(password, salt, 64).toString('hex'), hash);
}

// โทเคนผูกกับ hash ของรหัสผ่าน: เปลี่ยน/รีเซ็ตรหัสแล้วเซสชันเดิมใช้ไม่ได้ทันที
function sessionToken(roomId: string, passwordHash: string) {
  return createHmac('sha256', passwordHash).update(`admin:${roomId}`).digest('hex');
}

// ห้องที่ยังไม่เคยตั้งรหัส ใช้รหัสเริ่มต้นนี้
export const DEFAULT_ADMIN_PASSWORD = 'ADMIN';
export const sessionKey = (passwordHash: string | null) => passwordHash || `unset:${DEFAULT_ADMIN_PASSWORD}`;

const cookieName = (roomId: string) => `jt_admin_${roomId}`;

export function setAdminCookie(res: NextResponse, roomId: string, passwordHash: string) {
  res.cookies.set(cookieName(roomId), sessionToken(roomId, passwordHash), {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_SECONDS,
  });
}

export async function isAdmin(req: NextRequest, roomId: string) {
  const [room] = await sql`SELECT id, admin_password_hash FROM rooms WHERE id = ${roomId}`;
  if (!room) return false;
  const token = req.cookies.get(cookieName(room.id))?.value;
  return !!token && safeEqual(token, sessionToken(room.id, sessionKey(room.admin_password_hash)));
}

export const unauthorized = () =>
  NextResponse.json({ error: 'กรุณาเข้าสู่ระบบจัดการห้องใหม่อีกครั้ง' }, { status: 401 });

// ห้ามส่ง hash รหัสผ่านออกไปที่เบราว์เซอร์
export function publicRoom(room: any) {
  if (!room) return null;
  const { admin_password_hash, ...rest } = room;
  return rest;
}
