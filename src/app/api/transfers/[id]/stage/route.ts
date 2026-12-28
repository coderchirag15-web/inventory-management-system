import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import {
  emitDualStoreTransferNotifications,
  type TransferNotificationEvent,
} from '@/lib/transferNotifications';

type PgError = {
  code?: string;
  message?: string;
  detail?: string;
  constraint?: string;
};

type Queryable = {
  query: <T = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ) => Promise<{ rows: T[]; rowCount: number | null }>;
};

function mapActionToStatus(rawInput: string): {
  status: string;
  fallbackStatus?: string;
  event?: TransferNotificationEvent;
} | null {
  const raw = rawInput.trim().toUpperCase().replace(/[\s-]+/g, '_');

  if (
    raw === 'CREATE' ||
    raw === 'CREATED' ||
    raw === 'PENDING' ||
    raw === 'PENDING_APPROVAL'
  ) {
    return { status: 'PENDING_APPROVAL', fallbackStatus: 'CREATED', event: 'CREATED' };
  }

  if (raw === 'APPROVE' || raw === 'APPROVED' || raw === 'APPROVED_FOR_DISPATCH') {
    return {
      status: 'APPROVED',
      fallbackStatus: 'APPROVED_FOR_DISPATCH',
      event: 'APPROVED',
    };
  }

  if (raw === 'REJECT' || raw === 'REJECTED' || raw === 'DECLINE' || raw === 'DECLINED') {
    return { status: 'REJECTED', event: 'REJECTED' };
  }

  if (
    raw === 'DISPATCH' ||
    raw === 'DISPATCHED' ||
    raw === 'SHIP' ||
    raw === 'IN_TRANSIT'
  ) {
    return { status: 'DISPATCHED', fallbackStatus: 'IN_TRANSIT', event: 'DISPATCHED' };
  }

  if (
    raw === 'RECEIVE' ||
    raw === 'RECEIVED' ||
    raw === 'RECEIVED_AT_DEST' ||
    raw === 'VERIFY' ||
    raw === 'VERIFIED' ||
    raw === 'CONFIRM' ||
    raw === 'CONFIRM_RECEIPT'
  ) {
    return { status: 'RECEIVED', fallbackStatus: 'RECEIVED_AT_DEST', event: 'RECEIVED' };
  }

  return null;
}

async function resolveStoreRef(client: Queryable, raw?: string | null): Promise<string> {
  const clean = String(raw ?? '').trim();
  if (!clean) return '';

  await client.query('savepoint sp_stage_store_lookup');
  try {
    const res = await client.query<{ id: string }>(
      `select id::text as id
       from stores
       where lower(id::text) = lower($1)
          or lower(name) = lower($1)
       limit 1`,
      [clean]
    );
    await client.query('release savepoint sp_stage_store_lookup');
    if (res.rows[0]?.id) return res.rows[0].id;
  } catch {
    await client.query('rollback to savepoint sp_stage_store_lookup');
  }

  return clean;
}

async function buildItemSummary(client: Queryable, transferId: string): Promise<string | undefined> {
  await client.query('savepoint sp_stage_items');
  try {
    const res = await client.query<{ sku: string | null; sent_qty: number | null }>(
      `select v.sku, ti.sent_qty
       from transfer_items ti
       left join variants v on v.id = ti.variant_id
       where ti.transfer_id::text = $1
       limit 3`,
      [transferId]
    );
    await client.query('release savepoint sp_stage_items');
    if (res.rows.length === 0) return undefined;
    return res.rows
      .map((r) => `${Math.max(1, Number(r.sent_qty) || 1)} × ${r.sku || 'ITEM'}`)
      .join(', ');
  } catch {
    await client.query('rollback to savepoint sp_stage_items');
    return undefined;
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const transferId = decodeURIComponent(id ?? '').trim();

  if (!transferId || transferId === '[id]') {
    return NextResponse.json({ error: 'Invalid transfer id.' }, { status: 400 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    stage?: string;
    status?: string;
    type?: string;
    carrier?: string;
    actorStoreId?: string;
    fromStoreId?: string;
    toStoreId?: string;
    items?: unknown[];
  };

  let rawAction = String(
    body.action ?? body.stage ?? body.status ?? body.type ?? ''
  ).trim();

  if (!rawAction && (body.fromStoreId || body.toStoreId || Array.isArray(body.items))) {
    rawAction = 'CREATED';
  }

  const mapped = mapActionToStatus(rawAction);
  if (!mapped) {
    return NextResponse.json(
      { error: `Unsupported stage action: "${rawAction || 'empty'}".` },
      { status: 400 }
    );
  }

  const client = await pool.connect();
  try {
    await client.query('begin');

    const colsRes = await client.query<{ column_name: string }>(
      `select column_name
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'transfers'`
    );
    const cols = new Set(colsRes.rows.map((r) => r.column_name));

    const existing = await client.query<{
      id: string;
      challanNo: string;
      fromStoreId: string;
      toStoreId: string;
      status: string;
    }>(
      `select id::text as id,
              challan_no as "challanNo",
              from_store_id::text as "fromStoreId",
              to_store_id::text as "toStoreId",
              status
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

    const runUpdate = async (statusVal: string) => {
      const sets: string[] = ['status = $2'];
      const params: Array<string | null> = [row.id, statusVal];

      if (statusVal === 'DISPATCHED' || statusVal === 'IN_TRANSIT') {
        if (cols.has('dispatched_at')) {
          sets.push('dispatched_at = coalesce(dispatched_at, now())');
        }
        if (cols.has('carrier') && body.carrier?.trim()) {
          params.push(body.carrier.trim());
          sets.push(`carrier = coalesce($${params.length}, carrier)`);
        }
      }

      if (statusVal === 'RECEIVED' || statusVal === 'RECEIVED_AT_DEST') {
        if (cols.has('received_at')) {
          sets.push('received_at = coalesce(received_at, now())');
        }
      }

      return client.query<{
        id: string;
        challanNo: string;
        status: string;
      }>(
        `update transfers
         set ${sets.join(', ')}
         where id::text = $1
         returning id::text as id, challan_no as "challanNo", status`,
        params
      );
    };

    let updated;
    await client.query('savepoint sp_stage_update');
    try {
      updated = await runUpdate(mapped.status);
      await client.query('release savepoint sp_stage_update');
    } catch (err) {
      const pgErr = err as PgError;
      await client.query('rollback to savepoint sp_stage_update');
      if (pgErr?.code === '23514' && mapped.fallbackStatus) {
        updated = await runUpdate(mapped.fallbackStatus);
      } else {
        throw err;
      }
    }

    if (mapped.event) {
      const fromStoreId = await resolveStoreRef(client, row.fromStoreId);
      const toStoreId = await resolveStoreRef(client, row.toStoreId);
      const actorStoreId = body.actorStoreId
        ? await resolveStoreRef(client, body.actorStoreId)
        : mapped.event === 'DISPATCHED'
        ? fromStoreId
        : toStoreId;
      const itemSummary = await buildItemSummary(client, row.id);

      await emitDualStoreTransferNotifications(client, {
        event: mapped.event,
        transferId: row.id,
        challanNo: row.challanNo,
        fromStoreId,
        toStoreId,
        actorStoreId,
        itemSummary,
      });
    }

    await client.query('commit');
    return NextResponse.json({ ok: true, transfer: updated.rows[0] });
  } catch (err) {
    await client.query('rollback').catch(() => {});
    const pgErr = err as PgError;
    console.error('[/api/transfers/[id]/stage] error:', pgErr);
    return NextResponse.json(
      { error: pgErr?.message || 'Stage update failed.' },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}