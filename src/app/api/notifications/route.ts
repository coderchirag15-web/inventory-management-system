import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

export async function PATCH() {
  try {
    await pool.query(`update notifications set is_read = true where is_read = false`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update notifications.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}