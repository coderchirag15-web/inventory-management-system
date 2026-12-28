import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const transferId = decodeURIComponent(id ?? '').trim();

  if (!transferId || transferId === '[id]') {
    return NextResponse.json({ error: 'Invalid transfer id.' }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query('begin');

    const updated = await client.query<{
      id: string;
      challanNo: string;
      status: string;
    }>(
      `update transfers
       set status = 'REJECTED'
       where id::text = $1 or challan_no = $1
       returning id::text as id, challan_no as "challanNo", status`,
      [transferId]
    );

    if (updated.rowCount === 0) {
      await client.query('rollback');
      return NextResponse.json({ error: 'Transfer challan not found.' }, { status: 404 });
    }

    await client.query('savepoint sp_notif');
    try {
      const rowId = updated.rows[0].id;
      const notifCol = await client.query<{ data_type: string }>(
        `select data_type
         from information_schema.columns
         where table_schema = 'public'
           and table_name = 'notifications'
           and column_name = 'transfer_id'
         limit 1`
      );
      const tidType = notifCol.rows[0]?.data_type;
      if (tidType === 'uuid' && UUID_RE.test(rowId)) {
        await client.query(
          `update notifications set is_read = true, can_approve = false where transfer_id = $1::uuid`,
          [rowId]
        );
      } else if (tidType) {
        await client.query(
          `update notifications set is_read = true, can_approve = false where transfer_id::text = $1`,
          [rowId]
        );
      }
      await client.query('release savepoint sp_notif');
    } catch {
      await client.query('rollback to savepoint sp_notif');
    }

    await client.query('commit');
    return NextResponse.json({ ok: true, transfer: updated.rows[0] });
  } catch (err) {
    await client.query('rollback').catch(() => {});
    const message = err instanceof Error ? err.message : 'Failed to reject challan.';
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}