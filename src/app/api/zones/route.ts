import { NextRequest, NextResponse } from 'next/server';
import { sql, ensureDatabaseSchema } from '@/lib/db';
import { isAdmin, unauthorized } from '@/lib/auth';

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const { searchParams } = new URL(req.url);
    const roomId = searchParams.get('roomId');

    if (!roomId) {
      return NextResponse.json({ error: 'roomId parameter is required' }, { status: 400 });
    }

    const rows = await sql`
      SELECT * FROM room_zones 
      WHERE room_id = ${roomId} 
      ORDER BY created_at ASC
    `;

    return NextResponse.json(rows);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error fetching zones' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const body = await req.json();
    const { room_id, zone_name, condition_text } = body;

    if (!room_id || !zone_name) {
      return NextResponse.json({ error: 'room_id and zone_name are required' }, { status: 400 });
    }

    if (!(await isAdmin(req, room_id))) return unauthorized();

    const rows = await sql`
      INSERT INTO room_zones (room_id, zone_name, condition_text)
      VALUES (${room_id}, ${zone_name}, ${condition_text || null})
      RETURNING *
    `;

    return NextResponse.json(rows[0]);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error creating zone' }, { status: 500 });
  }
}

// ลบโซน: เอาโซนออกจากโต๊ะที่เคยกำหนดไว้ด้วย (ทำในธุรกรรมเดียว)
export async function DELETE(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const zoneId = new URL(req.url).searchParams.get('id');
    if (!zoneId) {
      return NextResponse.json({ error: 'id parameter is required' }, { status: 400 });
    }

    const [zone] = await sql`SELECT room_id FROM room_zones WHERE id = ${zoneId}`;
    if (!zone) return NextResponse.json({ success: true });
    if (!(await isAdmin(req, zone.room_id))) return unauthorized();

    await sql.transaction([
      sql`
        UPDATE rooms
        SET layout_config = (
          SELECT COALESCE(jsonb_agg(CASE WHEN d->>'zoneId' = ${zoneId} THEN d - 'zoneId' ELSE d END), '[]'::jsonb)
          FROM jsonb_array_elements(layout_config) AS d
        )
        WHERE id = ${zone.room_id}
      `,
      sql`DELETE FROM room_zones WHERE id = ${zoneId}`,
    ]);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Error deleting zone' }, { status: 500 });
  }
}
