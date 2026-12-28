import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { emitDualStoreTransferNotifications } from '@/lib/transferNotifications';

interface IncomingItem {
  variantId?: string;
  variant_id?: string;
  sku?: string;
  sentQty?: number;
  sent_qty?: number;
  receivedQty?: number;
  received_qty?: number;
  qty?: number;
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
    items?: IncomingItem[];
    actorRole?: string;
  };

  const client = await pool.connect();
  try {
    await client.query('begin');

    const trRes = await client.query<{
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

    if (trRes.rowCount === 0) {
      await client.query('rollback');
      return NextResponse.json({ error: 'Transfer challan not found.' }, { status: 404 });
    }

    const tr = trRes.rows[0];
    const status = (tr.status || '').trim().toUpperCase();

    if (status === 'RECEIVED' || status === 'RECEIVED_AT_DEST') {
      await client.query('commit');
      return NextResponse.json({ ok: true, alreadyReceived: true, transfer: tr });
    }

    if (status === 'REJECTED') {
      await client.query('rollback');
      return NextResponse.json(
        { error: 'Cannot receive a rejected challan.' },
        { status: 400 }
      );
    }

    let items = Array.isArray(body.items) ? body.items : [];

    if (items.length === 0) {
      const dbItems = await client.query<IncomingItem>(
        `select variant_id::text as "variantId",
                coalesce(sent_qty, received_qty, 1) as "receivedQty",
                coalesce(sent_qty, 1) as "sentQty"
         from transfer_items
         where transfer_id::text = $1`,
        [tr.id]
      );
      items = dbItems.rows;
    }

    const colsRes = await client.query<{ column_name: string }>(
      `select column_name
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'transfers'`
    );
    const cols = new Set(colsRes.rows.map((r) => r.column_name));

    const sets = [`status = 'RECEIVED'`];
    if (cols.has('received_at')) {
      sets.push('received_at = coalesce(received_at, now())');
    }

    const updated = await client.query(
      `update transfers
       set ${sets.join(', ')}
       where id::text = $1
       returning id::text as id, challan_no as "challanNo", status`,
      [tr.id]
    );

    for (const item of items) {
      const rawVariantId = String(item.variantId ?? item.variant_id ?? '').trim();
      const rawSku = String(item.sku ?? '').trim().toUpperCase();
      const recvQty = Math.max(
        0,
        Math.floor(
          Number(item.receivedQty ?? item.received_qty ?? item.qty ?? item.sentQty ?? 0) || 0
        )
      );
      if (recvQty <= 0) continue;

      await client.query('savepoint sp_inv');
      try {
        let resolvedVariantId = rawVariantId;
        if (!resolvedVariantId && rawSku) {
          const vRes = await client.query<{ id: string }>(
            `select id::text as id from variants where upper(sku) = $1 limit 1`,
            [rawSku]
          );
          resolvedVariantId = vRes.rows[0]?.id ?? '';
        }

        if (resolvedVariantId) {
          const invRes = await client.query(
            `update inventory
             set available_qty = coalesce(available_qty, 0) + $3,
                 in_transit_qty = greatest(0, coalesce(in_transit_qty, 0) - $3)
             where store_id::text = $1 and variant_id::text = $2`,
            [tr.toStoreId, resolvedVariantId, recvQty]
          );
          if (invRes.rowCount === 0) {
            await client.query(
              `insert into inventory (store_id, variant_id, available_qty, in_transit_qty)
               values ($1, $2, $3, 0)
               on conflict do nothing`,
              [tr.toStoreId, resolvedVariantId, recvQty]
            );
          }
        }
        await client.query('release savepoint sp_inv');
      } catch {
        await client.query('rollback to savepoint sp_inv');
      }
    }

    await emitDualStoreTransferNotifications(client, {
      event: 'RECEIVED',
      transferId: tr.id,
      challanNo: tr.challanNo,
      fromStoreId: tr.fromStoreId,
      toStoreId: tr.toStoreId,
      actorStoreId: tr.toStoreId,
    });

    await client.query('commit');
    return NextResponse.json({ ok: true, transfer: updated.rows[0] });
  } catch (err) {
    await client.query('rollback').catch(() => {});
    const message = err instanceof Error ? err.message : 'Failed to confirm receipt.';
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}