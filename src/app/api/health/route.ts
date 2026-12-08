import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

export async function GET() {
  try {
    const res = await pool.query('select now() as server_time');
    return NextResponse.json({
      ok: true,
      region: 'ap-south-1',
      serverTime: res.rows[0]?.server_time,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database connection failed.';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}