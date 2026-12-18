import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

const CACHE_TTL_MS = 10_000;
let cachedPayload: { data: Record<string, unknown>; expiresAt: number } | null = null;

export async function GET() {
  try {
    const now = Date.now();
    if (cachedPayload && cachedPayload.expiresAt > now) {
      return NextResponse.json(cachedPayload.data, {
        headers: {
          'Cache-Control': 'private, max-age=10, stale-while-revalidate=20',
          'X-Bootstrap-Cache': 'hit',
        },
      });
    }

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
        `select
           t.id,
           t.challan_no as "challanNo",
           t.from_store_id as "fromStoreId",
           t.to_store_id as "toStoreId",
           t.status,
           t.carrier,
           t.dispatched_at as "dispatchedAt",
           t.received_at as "receivedAt",
           coalesce(
             json_agg(
               json_build_object(
                 'variantId', ti.variant_id,
                 'sentQty', ti.sent_qty,
                 'receivedQty', ti.received_qty
               )
             ) filter (where ti.variant_id is not null),
             '[]'::json
           ) as items
         from transfers t
         left join transfer_items ti on ti.transfer_id = t.id
         group by t.id
         order by t.dispatched_at desc
         limit 50`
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

    const payload = {
      stores: stores.rows,
      variants: variants.rows,
      balances: balances.rows,
      transfers: transfers.rows,
      movements: movements.rows,
      notifications: notifications.rows,
    };

    cachedPayload = { data: payload, expiresAt: now + CACHE_TTL_MS };

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'private, max-age=10, stale-while-revalidate=20',
        'X-Bootstrap-Cache': 'miss',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load database state.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}