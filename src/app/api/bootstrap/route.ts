import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

async function safeQuery<T extends Record<string, unknown>>(
  sql: string,
  fallbackSql?: string
): Promise<{ rows: T[]; error?: string }> {
  try {
    const res = await pool.query<T>(sql);
    return { rows: res.rows };
  } catch (err) {
    if (fallbackSql) {
      try {
        const res = await pool.query<T>(fallbackSql);
        return { rows: res.rows };
      } catch (fallbackErr) {
        const msg =
          fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
        return { rows: [], error: msg };
      }
    }
    const msg = err instanceof Error ? err.message : String(err);
    return { rows: [], error: msg };
  }
}

export async function GET() {
  try {
    const [
      storesRes,
      variantsRes,
      balancesRes,
      transfersRes,
      movementsRes,
      notificationsRes,
    ] = await Promise.all([
      safeQuery(`select trim(id) as id, name, city from stores order by name`),
      safeQuery(
        `select id, sku, style_name as "styleName", category, color, size,
                mrp::float8 as mrp, hsn_code as "hsnCode",
                gst_percent::float8 as "gstPercent", photo_url as "photoUrl"
         from variants order by created_at desc`
      ),
      safeQuery(
        `select trim(store_id) as "storeId", variant_id as "variantId",
                available_qty as "availableQty", in_transit_qty as "inTransitQty"
         from inventory`
      ),
      safeQuery(
        `select
           t.id,
           t.challan_no as "challanNo",
           trim(t.from_store_id) as "fromStoreId",
           trim(t.to_store_id) as "toStoreId",
           t.status,
           t.carrier,
           t.dispatched_at as "dispatchedAt",
           t.received_at as "receivedAt",
           coalesce(
             json_agg(
               json_build_object(
                 'variantId', ti.variant_id,
                 'sku', v.sku,
                 'styleName', v.style_name,
                 'photoUrl', v.photo_url,
                 'mrp', v.mrp::float8,
                 'qty', coalesce(ti.sent_qty, ti.received_qty, 0),
                 'sentQty', ti.sent_qty,
                 'receivedQty', ti.received_qty,
                 'discrepancyNote', ti.discrepancy_note
               )
             ) filter (where ti.id is not null or ti.variant_id is not null),
             '[]'::json
           ) as items
         from transfers t
         left join transfer_items ti on ti.transfer_id = t.id
         left join variants v on v.id = ti.variant_id
         group by t.id
         order by t.dispatched_at desc nulls last, t.id desc
         limit 50`,
        `select
           t.id,
           t.challan_no as "challanNo",
           trim(t.from_store_id) as "fromStoreId",
           trim(t.to_store_id) as "toStoreId",
           t.status,
           t.carrier,
           t.dispatched_at as "dispatchedAt",
           t.received_at as "receivedAt",
           '[]'::json as items
         from transfers t
         order by t.dispatched_at desc nulls last, t.id desc
         limit 50`
      ),
      safeQuery(
        `select id, created_at as "createdAt", movement_type as type, trim(store_id) as "storeId",
                variant_id as "variantId", delta_qty as "deltaQty", reference_code as reference,
                actor_role as "actorRole"
         from stock_movements order by created_at desc limit 100`,
        `select id, created_at as "createdAt", type, trim(store_id) as "storeId",
                variant_id as "variantId", delta_qty as "deltaQty", reference,
                actor_role as "actorRole"
         from stock_movements order by created_at desc limit 100`
      ),
      safeQuery(
        `select id, title, message, transfer_id as "transferId", recipient_role as "recipientRole",
                trim(recipient_store_id) as "recipientStoreId",
                coalesce(can_approve, false) as "canApprove",
                is_read as "isRead", created_at as "createdAt"
         from notifications order by created_at desc limit 50`,
        `select id, title, message, transfer_id as "transferId", recipient_role as "recipientRole",
                null::text as "recipientStoreId",
                false as "canApprove",
                is_read as "isRead", created_at as "createdAt"
         from notifications order by created_at desc limit 50`
      ),
    ]);

    const errors = {
      stores: storesRes.error,
      variants: variantsRes.error,
      balances: balancesRes.error,
      transfers: transfersRes.error,
      movements: movementsRes.error,
      notifications: notificationsRes.error,
    };

    const hasAnyError = Object.values(errors).some(Boolean);
    if (hasAnyError) {
      console.error('[/api/bootstrap] partial query errors:', errors);
    }

    return NextResponse.json(
      {
        stores: storesRes.rows,
        variants: variantsRes.rows,
        balances: balancesRes.rows,
        transfers: transfersRes.rows,
        movements: movementsRes.rows,
        notifications: notificationsRes.rows,
        ...(hasAnyError ? { _warnings: errors } : {}),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[/api/bootstrap] fatal error:', err);
    const message =
      err instanceof Error ? err.message : 'Failed to load database state.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}