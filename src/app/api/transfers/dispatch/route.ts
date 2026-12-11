import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requireRole } from '@/lib/apiAuth';

interface DispatchItemInput {
  sku: string;
  qty: number;
}

interface DispatchPayload {
  fromStoreId: string;
  toStoreId: string;
  carrier?: string;
  actorRole?: string;
  items: DispatchItemInput[];
}

export async function POST(req: Request) {
  const auth = await requireRole(['OWNER_ADMIN', 'STORE_MANAGER', 'STORE_STAFF']);
  if (!auth.ok) return auth.response;

  const client = await pool.connect();
  try {
    const body = (await req.json()) as DispatchPayload;
    const carrier = (body.carrier || '').trim() || 'Blue Dart Express';

    if (!body.fromStoreId || !body.toStoreId || body.fromStoreId === body.toStoreId) {
      return NextResponse.json(
        { error: 'Select distinct From Store and To Store.' },
        { status: 400 }
      );
    }

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: 'Add at least one item to dispatch.' },
        { status: 400 }
      );
    }

    await client.query('BEGIN');

    const countRes = await client.query(`select count(*)::int as total from transfers`);
    const nextNum = 106 + (countRes.rows[0]?.total ?? 0);
    const challanNo = `TR-${nextNum}`;

    const trRes = await client.query(
      `insert into transfers (challan_no, from_store_id, to_store_id, status, carrier)
       values ($1, $2, $3, 'IN_TRANSIT', $4)
       returning id, challan_no as "challanNo", status, dispatched_at as "dispatchedAt"`,
      [challanNo, body.fromStoreId, body.toStoreId, carrier]
    );
    const transfer = trRes.rows[0];

    for (const line of body.items) {
      const sku = (line.sku || '').trim().toUpperCase();
      const qty = Math.floor(Number(line.qty));
      if (!sku || qty <= 0) continue;

      const varRes = await client.query(`select id from variants where sku = $1`, [sku]);
      if (varRes.rowCount === 0) {
        throw new Error(`SKU ${sku} not found.`);
      }
      const variantId: string = varRes.rows[0].id;

      const ded = await client.query(
        `update inventory
         set available_qty = available_qty - $1, updated_at = now()
         where store_id = $2 and variant_id = $3 and available_qty >= $1
         returning available_qty`,
        [qty, body.fromStoreId, variantId]
      );
      if (ded.rowCount === 0) {
        throw new Error(`Insufficient stock for ${sku} at sending store.`);
      }

      await client.query(
        `insert into inventory (store_id, variant_id, available_qty, in_transit_qty)
         values ($1, $2, 0, $3)
         on conflict (store_id, variant_id)
         do update set in_transit_qty = inventory.in_transit_qty + excluded.in_transit_qty, updated_at = now()`,
        [body.toStoreId, variantId, qty]
      );

      await client.query(
        `insert into transfer_items (transfer_id, variant_id, sent_qty, received_qty)
         values ($1, $2, $3, 0)`,
        [transfer.id, variantId, qty]
      );

      await client.query(
        `insert into stock_movements (movement_type, store_id, variant_id, delta_qty, reference_code, actor_role)
         values ('TRANSFER_OUT', $1, $2, $3, $4, $5)`,
        [body.fromStoreId, variantId, -qty, `CHALLAN #${challanNo}`, body.actorRole ?? auth.role]
      );
    }

    await client.query('COMMIT');
    return NextResponse.json({ ok: true, transfer });
  } catch (err) {
    await client.query('ROLLBACK');
    const message = err instanceof Error ? err.message : 'Failed to dispatch challan.';
    return NextResponse.json({ error: message }, { status: 400 });
  } finally {
    client.release();
  }
}