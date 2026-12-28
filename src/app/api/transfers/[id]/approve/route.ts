import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { emitDualStoreTransferNotifications } from '@/lib/transferNotifications';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PgError = {
  code?: string;
  message?: string;
  detail?: string;
  constraint?: string;
  where?: string;
  routine?: string;
};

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

    const existing = await client.query<{
      id: string;
      status: string;
      challanNo: string;
      fromStoreId: string;
      toStoreId: string;
    }>(
      `select id::text as id,
              status,
              challan_no as "challanNo",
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
    const currentStatus = (row.status || '').trim().toUpperCase();
    if (currentStatus === 'RECEIVED' || currentStatus === 'RECEIVED_AT_DEST') {
      await client.query('rollback');
      return NextResponse.json(
        { error: 'Cannot approve a challan that is already received.' },
        { status: 409 }
      );
    }

    const runUpdate = (statusValue: string) =>
      client.query<{ id: string; challanNo: string; status: string }>(
        `update transfers
         set status = $2
         where id::text = $1
         returning id::text as id, challan_no as "challanNo", status`,
        [row.id, statusValue]
      );

    let updated;
    await client.query('savepoint sp_update');
    try {
      updated = await runUpdate('APPROVED');
      await client.query('release savepoint sp_update');
    } catch (updateErr) {
      const pgErr = updateErr as PgError;
      await client.query('rollback to savepoint sp_update');

      if (pgErr?.code === '23514') {
        updated = await runUpdate('APPROVED_FOR_DISPATCH');
      } else {
        throw updateErr;
      }
    }

    await client.query('savepoint sp_notif');
    try {
      const notifCols = await client.query<{ column_name: string; data_type: string }>(
        `select column_name, data_type
         from information_schema.columns
         where table_schema = 'public'
           and table_name = 'notifications'
           and column_name in ('transfer_id', 'is_read', 'can_approve')`
      );
      const colMap = new Map(notifCols.rows.map((r) => [r.column_name, r.data_type]));
      const tidType = colMap.get('transfer_id');

      if (tidType) {
        const sets: string[] = [];
        if (colMap.has('is_read')) sets.push('is_read = true');
        if (colMap.has('can_approve')) sets.push('can_approve = false');

        if (sets.length > 0) {
          if (tidType === 'uuid' && UUID_RE.test(row.id)) {
            await client.query(
              `update notifications set ${sets.join(', ')} where transfer_id = $1::uuid`,
              [row.id]
            );
          } else {
            await client.query(
              `update notifications set ${sets.join(', ')} where transfer_id::text = $1`,
              [row.id]
            );
          }
        }
      }
      await client.query('release savepoint sp_notif');
    } catch {
      await client.query('rollback to savepoint sp_notif');
    }

    await emitDualStoreTransferNotifications(client, {
      event: 'APPROVED',
      transferId: row.id,
      challanNo: row.challanNo,
      fromStoreId: row.fromStoreId,
      toStoreId: row.toStoreId,
      actorStoreId: row.toStoreId,
    });

    await client.query('commit');

    return NextResponse.json({
      ok: true,
      transfer: updated.rows[0],
    });
  } catch (err) {
    await client.query('rollback').catch(() => {});
    const pgErr = err as PgError;
    console.error('[/api/transfers/[id]/approve] error:', pgErr);
    return NextResponse.json(
      {
        error: pgErr?.message || 'Failed to approve challan.',
        code: pgErr?.code,
        constraint: pgErr?.constraint,
        detail: pgErr?.detail,
        where: pgErr?.where,
        routine: pgErr?.routine,
      },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}