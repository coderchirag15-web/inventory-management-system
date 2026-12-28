import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';

async function emitOwnerOnlyDeleteNotification(
  client: {
    query: <T = Record<string, unknown>>(
      sql: string,
      params?: unknown[]
    ) => Promise<{ rows: T[]; rowCount: number | null }>;
  },
  params: {
    challanNo: string;
    fromStoreId: string;
    toStoreId: string;
  }
) {
  await client.query('savepoint sp_owner_del_notif');
  try {
    const colsRes = await client.query<{ column_name: string }>(
      `select column_name
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'notifications'`
    );
    if (colsRes.rows.length === 0) {
      await client.query('release savepoint sp_owner_del_notif');
      return;
    }

    const cols = new Set(colsRes.rows.map((r) => r.column_name));
    const title = `Challan Deleted ${params.challanNo}`;
    const message = `Owner deleted challan ${params.challanNo} (${params.fromStoreId} → ${params.toStoreId}).`;

    const insertCols: string[] = [];
    const placeholders: string[] = [];
    const values: unknown[] = [];

    const pushCol = (col: string, val: unknown) => {
      insertCols.push(col);
      values.push(val);
      placeholders.push(`$${values.length}`);
    };

    if (cols.has('title')) pushCol('title', title);
    if (cols.has('message')) pushCol('message', message);
    if (cols.has('recipient_role')) pushCol('recipient_role', 'OWNER_ADMIN');
    if (cols.has('event_type')) pushCol('event_type', 'TRANSFER_DELETED');
    if (cols.has('challan_no')) pushCol('challan_no', params.challanNo);
    if (cols.has('is_read')) pushCol('is_read', false);
    if (cols.has('can_approve')) pushCol('can_approve', false);
    // Intentionally leave store_id / recipient_store_id NULL so store feeds do not receive it
    if (cols.has('store_id')) pushCol('store_id', null);
    if (cols.has('recipient_store_id')) pushCol('recipient_store_id', null);

    if (insertCols.length > 0) {
      await client.query(
        `insert into notifications (${insertCols.join(', ')}) values (${placeholders.join(', ')})`,
        values
      );
    }

    await client.query('release savepoint sp_owner_del_notif');
  } catch {
    await client.query('rollback to savepoint sp_owner_del_notif');
  }
}

export async function DELETE(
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

    const existing = await client.query<{
      id: string;
      challanNo: string;
      fromStoreId: string;
      toStoreId: string;
    }>(
      `select id::text as id,
              coalesce(challan_no, id::text) as "challanNo",
              from_store_id::text as "fromStoreId",
              to_store_id::text as "toStoreId"
       from transfers
       where id::text = $1 or challan_no = $1
       limit 1`,
      [transferId]
    );

    if (existing.rowCount === 0) {
      await client.query('rollback');
      return NextResponse.json({ error: 'Transfer challan not found.' }, { status: 404 });
    }

    const row = existing.rows[0];

    await client.query('savepoint sp_del_items');
    try {
      await client.query(`delete from transfer_items where transfer_id::text = $1`, [row.id]);
      await client.query('release savepoint sp_del_items');
    } catch {
      await client.query('rollback to savepoint sp_del_items');
    }

    await client.query(`delete from transfers where id::text = $1`, [row.id]);

    await emitOwnerOnlyDeleteNotification(client, {
      challanNo: row.challanNo,
      fromStoreId: row.fromStoreId,
      toStoreId: row.toStoreId,
    });

    await client.query('commit');
    return NextResponse.json({ ok: true, deletedId: row.id });
  } catch (err) {
    await client.query('rollback').catch(() => {});
    const message = err instanceof Error ? err.message : 'Failed to delete challan.';
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}