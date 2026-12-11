import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requireRole } from '@/lib/apiAuth';

interface SalePayload {
  storeId: string;
  sku: string;
  type: 'SALE' | 'RETURN';
  qty: number;
  reference?: string;
  actorRole?: string;
}

export async function POST(req: Request) {
  const auth = await requireRole(['OWNER_ADMIN', 'STORE_MANAGER', 'STORE_STAFF']);
  if (!auth.ok) return auth.response;

  const client = await pool.connect();
  try {
    const body = (await req.json()) as SalePayload;
    const qty = Math.floor(Number(body.qty));
    const sku = (body.sku || '').trim().toUpperCase();

    if (!body.storeId || !sku || qty <= 0 || (body.type !== 'SALE' && body.type !== 'RETURN')) {
      return NextResponse.json({ error: 'Invalid sale or return payload.' }, { status: 400 });
    }

    await client.query('BEGIN');

    const varRes = await client.query(`select id from variants where sku = $1`, [sku]);
    if (varRes.rowCount === 0) {
      throw new Error(`SKU ${sku} not found.`);
    }
    const variantId: string = varRes.rows[0].id;

    if (body.type === 'SALE') {
      const upd = await client.query(
        `update inventory
         set available_qty = available_qty - $1, updated_at = now()
         where store_id = $2 and variant_id = $3 and available_qty >= $1
         returning available_qty`,
        [qty, body.storeId, variantId]
      );
      if (upd.rowCount === 0) {
        throw new Error(`Insufficient stock for ${sku} at selected store.`);
      }
    } else {
      await client.query(
        `insert into inventory (store_id, variant_id, available_qty, in_transit_qty)
         values ($1, $2, $3, 0)
         on conflict (store_id, variant_id)
         do update set available_qty = inventory.available_qty + excluded.available_qty, updated_at = now()`,
        [body.storeId, variantId, qty]
      );
    }

    const delta = body.type === 'SALE' ? -qty : qty;
    const ref =
      (body.reference || '').trim() ||
      (body.type === 'SALE' ? 'POS-COUNTER' : 'CUSTOMER-RETURN');

    await client.query(
      `insert into stock_movements (movement_type, store_id, variant_id, delta_qty, reference_code, actor_role)
       values ($1, $2, $3, $4, $5, $6)`,
      [body.type, body.storeId, variantId, delta, ref, body.actorRole ?? auth.role]
    );

    await client.query('COMMIT');
    return NextResponse.json({ ok: true, sku, type: body.type, deltaQty: delta });
  } catch (err) {
    await client.query('ROLLBACK');
    const message = err instanceof Error ? err.message : 'Transaction failed.';
    return NextResponse.json({ error: message }, { status: 400 });
  } finally {
    client.release();
  }
}