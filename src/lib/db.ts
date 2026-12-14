import { neon } from '@neondatabase/serverless';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL environment variable is not defined.');
}

export const sql = neon(databaseUrl);

let initialized = false;

export async function ensureDatabaseSchema() {
  if (initialized) return;
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS rooms (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          name TEXT NOT NULL,
          layout_config JSONB DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          join_code TEXT UNIQUE,
          start_time TIMESTAMPTZ,
          end_time TIMESTAMPTZ
      );
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS bookings (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          room_id UUID REFERENCES rooms(id) ON DELETE CASCADE,
          desk_id TEXT NOT NULL,
          user_name TEXT NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          confirmation_name TEXT,
          CONSTRAINT unique_room_desk UNIQUE(room_id, desk_id)
      );
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS students (
          room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
          student_id TEXT NOT NULL,
          full_name TEXT NOT NULL,
          class_name TEXT,
          note TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          PRIMARY KEY (room_id, student_id)
      );
    `;

    await sql`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS admin_password_hash TEXT`;
    await sql`ALTER TABLE students ADD COLUMN IF NOT EXISTS student_no TEXT`;
    await sql`ALTER TABLE students ADD COLUMN IF NOT EXISTS nickname TEXT`;
    await sql`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS student_id TEXT`;
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS unique_room_student
      ON bookings (room_id, student_id) WHERE student_id IS NOT NULL
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS room_zones (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          room_id UUID REFERENCES rooms(id) ON DELETE CASCADE,
          zone_name TEXT NOT NULL,
          condition_text TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS room_queues (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          room_id UUID REFERENCES rooms(id) ON DELETE CASCADE,
          user_name TEXT NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `;

    await sql`ALTER TABLE room_queues ADD COLUMN IF NOT EXISTS student_id TEXT`;
    await sql`ALTER TABLE room_queues ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ DEFAULT NOW()`;
    await sql`ALTER TABLE room_queues ADD COLUMN IF NOT EXISTS admitted_at TIMESTAMPTZ`;
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS unique_queue_student
      ON room_queues (room_id, student_id) WHERE student_id IS NOT NULL
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS feedbacks (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          message TEXT NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `;
    initialized = true;
  } catch (err) {
    console.error('Failed to initialize database schema:', err);
  }
}
