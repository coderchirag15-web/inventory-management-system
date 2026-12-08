import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

interface DispatchPayload {
  fromStoreId: string;
  toStoreId: string;
  carrier?: string;
  actorRole?: string;
  items: { sku: string; qty: number }[];
}

export async function POST(req: Request) {
  const client = await pool.connect();
  try {
    const body = (await req.json()) as DispatchPayload;
    if (!body.fromStoreId || !body.toStoreId || body.fromStoreId === body.toStoreId) {
      return NextResponse.json({ error: 'Invalid source or destination store.' }, { status: 400 });
    }
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json({ error: 'At least one item is required.' }, { status: 400 });
    }

    await client.query('BEGIN');

    const challanNo = `TR-${Date.now().toString().slice(-5)}`;
    const transferRes = await client.query(
      `insert into transfers (challan_no, from_store_id, to_store_id, status, carrier)
       values ($1, $2, $3, 'IN_TRANSIT', $4)
       returning id, challan_no, status, dispatched_at`,
      [challanNo, body.fromStoreId, body.toStoreId, body.carrier ?? null]
    );
    const transfer = transferRes.rows[0];

    for (const item of body.items) {
      const qty = Math.floor(Number(item.qty));
      if (!item.sku || qty <= 0) {
        throw new Error('Invalid SKU or quantity.');
      }

      const varRes = await client.query(`select id from variants where sku = $1`, [
        item.sku.trim().toUpperCase(),
      ]);
      if (varRes.rowCount === 0) {
        throw new Error(`Unknown SKU: ${item.sku}`);
      }
      const variantId: string = varRes.rows[0].id;

      const deductRes = await client.query(
        `update inventory
         set available_qty = available_qty - $1, updated_at = now()
         where store_id = $2 and variant_id = $3 and available_qty >= $1
         returning available_qty`,
        [qty, body.fromStoreId, variantId]
      );
      if (deductRes.rowCount === 0) {
        throw new Error(`Insufficient available stock for ${item.sku} at source store.`);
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
        [body.fromStoreId, variantId, -qty, `CHALLAN #${challanNo}`, body.actorRole ?? 'STORE_MANAGER']
      );
    }

    await client.query('COMMIT');
    return NextResponse.json({ transfer }, { status: 201 });
  } catch (err) {
    await client.query('ROLLBACK');
    const message = err instanceof Error ? err.message : 'Failed to dispatch transfer.';
    return NextResponse.json({ error: message }, { status: 400 });
  } finally {
    client.release();
  }
}