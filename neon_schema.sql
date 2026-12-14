-- ============================================================
-- JongTee / SeatUp : SQL ของทั้งระบบ (ติดตั้งใหม่ทั้งหมด)
-- รันได้ทั้งใน Supabase SQL Editor และ Neon SQL Editor (PostgreSQL ล้วน)
-- รันซ้ำได้ปลอดภัย (idempotent)
-- ถ้ามีฐานข้อมูลเดิมอยู่แล้ว ให้รัน student_update.sql แทน
-- ============================================================

-- ห้อง / ผังที่นั่ง
CREATE TABLE IF NOT EXISTS rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    layout_config JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    join_code TEXT UNIQUE,
    start_time TIMESTAMPTZ,
    end_time TIMESTAMPTZ,
    admin_password_hash TEXT   -- รหัสจัดการห้อง (เก็บแบบ hash)
);

-- ทะเบียนนักเรียน: แต่ละห้องมีรายชื่อของตัวเอง (ผู้ใช้แต่ละที่เพิ่มเองได้ ไม่ปนกัน)
CREATE TABLE IF NOT EXISTS students (
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    full_name TEXT NOT NULL,
    class_name TEXT,
    note TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    student_no TEXT,   -- เลขที่
    nickname TEXT,     -- ชื่อเล่น
    PRIMARY KEY (room_id, student_id)
);

-- การจอง
CREATE TABLE IF NOT EXISTS bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID REFERENCES rooms(id) ON DELETE CASCADE,
    desk_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    confirmation_name TEXT,
    student_id TEXT,
    CONSTRAINT unique_room_desk UNIQUE(room_id, desk_id)
);

-- 1 รหัสนักเรียน จองได้ 1 ที่นั่งต่อห้อง
CREATE UNIQUE INDEX IF NOT EXISTS unique_room_student
    ON bookings (room_id, student_id) WHERE student_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_student ON bookings (room_id, student_id);

CREATE TABLE IF NOT EXISTS room_zones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID REFERENCES rooms(id) ON DELETE CASCADE,
    zone_name TEXT NOT NULL,
    condition_text TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS room_queues (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID REFERENCES rooms(id) ON DELETE CASCADE,
    user_name TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE room_queues ADD COLUMN IF NOT EXISTS student_id TEXT;
ALTER TABLE room_queues ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE room_queues ADD COLUMN IF NOT EXISTS admitted_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS unique_queue_student
    ON room_queues (room_id, student_id) WHERE student_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS feedbacks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ความปลอดภัยบน Supabase: ตารางใน public ถูกเปิดผ่าน anon API อัตโนมัติ
-- เปิด RLS โดยไม่สร้าง policy = ปิดการเข้าถึงจากภายนอก
-- แอปเข้าฐานข้อมูลผ่าน /api/* ด้วย connection string (สิทธิ์เจ้าของ) จึงไม่ได้รับผลกระทบ
-- (บน Neon คำสั่งเหล่านี้ไม่มีผลเสียใด ๆ)
ALTER TABLE rooms        ENABLE ROW LEVEL SECURITY;
ALTER TABLE students     ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings     ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_zones   ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_queues  ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedbacks    ENABLE ROW LEVEL SECURITY;
