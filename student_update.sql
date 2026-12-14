-- ============================================================
-- JongTee / SeatUp : อัปเกรดฐานข้อมูลเดิม -> ระบบรหัสประจำตัวนักเรียน
-- รันได้ทั้งใน Supabase SQL Editor และ Neon SQL Editor
-- รันซ้ำได้ปลอดภัย (idempotent) การจองเดิมไม่ถูกแตะต้อง
--
-- ทะเบียนนักเรียนแยกตามห้อง (room_id) ผู้ใช้แต่ละที่เพิ่มรายชื่อของตัวเองได้
-- โดยไม่ปนกัน
-- ============================================================

-- 1) ทะเบียนนักเรียนของแต่ละห้อง
CREATE TABLE IF NOT EXISTS students (
    room_id     UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    student_id  TEXT NOT NULL,            -- รหัสประจำตัว เช่น 65001
    full_name   TEXT NOT NULL,
    class_name  TEXT,                     -- ชั้น/ห้อง เช่น ม.6/2
    note        TEXT,
    created_at  TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (room_id, student_id)
);

ALTER TABLE students ADD COLUMN IF NOT EXISTS student_no TEXT;  -- เลขที่
ALTER TABLE students ADD COLUMN IF NOT EXISTS nickname TEXT;    -- ชื่อเล่น

-- รหัสจัดการห้อง (เก็บแบบ hash)
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS admin_password_hash TEXT;
-- ลืมรหัส: ล้างแล้วตั้งใหม่จากหน้า "เข้าสู่ระบบจัดการ"
--   UPDATE rooms SET admin_password_hash = NULL WHERE join_code = 'XXXXXX';

-- ระบบคิว
ALTER TABLE room_queues ADD COLUMN IF NOT EXISTS student_id TEXT;
ALTER TABLE room_queues ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE room_queues ADD COLUMN IF NOT EXISTS admitted_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS unique_queue_student
    ON room_queues (room_id, student_id) WHERE student_id IS NOT NULL;

-- 2) ผูกการจองกับรหัสนักเรียน (เว้นว่างได้ เพื่อไม่ให้การจองเก่าพัง)
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS student_id TEXT;

-- 1 รหัสนักเรียน จองได้ 1 ที่นั่งต่อห้อง (บังคับที่ระดับฐานข้อมูล)
CREATE UNIQUE INDEX IF NOT EXISTS unique_room_student
  ON bookings (room_id, student_id)
  WHERE student_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_student ON bookings (room_id, student_id);

-- 3) ความปลอดภัยบน Supabase (บน Neon ไม่มีผลเสีย)
ALTER TABLE students ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- ถ้าเคยรันสคริปต์เวอร์ชันแรก (students แบบไม่มี room_id) ไปแล้ว
-- ให้รันบรรทัดนี้ก่อน แล้วค่อยรันสคริปต์นี้ใหม่ (ลบเฉพาะรายชื่อ ไม่แตะการจอง):
--   ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_student_id_fkey;
--   DROP TABLE IF EXISTS students;
-- ------------------------------------------------------------

-- ตัวอย่างเพิ่มรายชื่อด้วย SQL (ปกติใช้ปุ่ม "นำเข้า CSV" ในหน้าแอดมิน):
-- INSERT INTO students (room_id, student_id, full_name, class_name) VALUES
--   ('<room uuid>', '65001', 'สมชาย ใจดี', 'ม.6/1'),
--   ('<room uuid>', '65002', 'สมหญิง รักเรียน', 'ม.6/1')
-- ON CONFLICT (room_id, student_id) DO UPDATE
--   SET full_name = EXCLUDED.full_name, class_name = EXCLUDED.class_name;

-- ตัวอย่างรายงาน: ผู้จอง + ข้อมูลนักเรียน (ตรงกับ CSV ที่ export)
-- SELECT b.desk_id, b.student_id, COALESCE(s.full_name, b.user_name) AS name,
--        s.class_name, b.created_at
-- FROM bookings b
-- LEFT JOIN students s ON s.room_id = b.room_id AND s.student_id = b.student_id
-- WHERE b.room_id = '<room uuid>'
-- ORDER BY b.created_at;
