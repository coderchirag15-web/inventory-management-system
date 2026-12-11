import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requireRole } from '@/lib/apiAuth';

export async function PATCH() {
  const auth = await requireRole(['OWNER_ADMIN', 'STORE_MANAGER']);
  if (!auth.ok) return auth.response;

  try {
    await pool.query(`update notifications set is_read = true where is_read = false`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update notifications.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}