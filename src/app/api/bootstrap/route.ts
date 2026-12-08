import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

export async function GET() {
  try {
    const [stores, variants, balances, transfers, movements, notifications] = await Promise.all([
      pool.query(`select id, name, city from stores order by name`),
      pool.query(
        `select id, sku, style_name as "styleName", category, color, size, mrp::float8 as mrp,
                hsn_code as "hsnCode", gst_percent::float8 as "gstPercent"
         from variants order by created_at desc`
      ),
      pool.query(
        `select store_id as "storeId", variant_id as "variantId",
                available_qty as "availableQty", in_transit_qty as "inTransitQty"
         from inventory`
      ),
      pool.query(
        `select id, challan_no as "challanNo", from_store_id as "fromStoreId", to_store_id as "toStoreId",
                status, carrier, dispatched_at as "dispatchedAt", received_at as "receivedAt"
         from transfers order by dispatched_at desc limit 50`
      ),
      pool.query(
        `select id, created_at as "createdAt", movement_type as type, store_id as "storeId",
                variant_id as "variantId", delta_qty as "deltaQty", reference_code as reference,
                actor_role as "actorRole"
         from stock_movements order by created_at desc limit 100`
      ),
      pool.query(
        `select id, title, message, transfer_id as "transferId", recipient_role as "recipientRole",
                is_read as "isRead", created_at as "createdAt"
         from notifications order by created_at desc limit 50`
      ),
    ]);

    return NextResponse.json({
      stores: stores.rows,
      variants: variants.rows,
      balances: balances.rows,
      transfers: transfers.rows,
      movements: movements.rows,
      notifications: notifications.rows,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load database state.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}