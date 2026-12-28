import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

export async function GET() {
  try {
    let transfersRows: Array<Record<string, unknown>> = [];

    try {
      const transfersRes = await pool.query(
        `select id::text as id,
                challan_no as "challanNo",
                from_store_id::text as "fromStoreId",
                to_store_id::text as "toStoreId",
                status,
                carrier,
                dispatched_at as "dispatchedAt",
                received_at as "receivedAt"
         from transfer_challans
         order by dispatched_at desc nulls last, id desc`
      );
      transfersRows = transfersRes.rows;
    } catch {
      const transfersRes = await pool.query(
        `select id::text as id,
                challan_no as "challanNo",
                from_store_id::text as "fromStoreId",
                to_store_id::text as "toStoreId",
                status,
                carrier,
                dispatched_at as "dispatchedAt",
                received_at as "receivedAt"
         from transfers
         order by dispatched_at desc nulls last, id desc`
      );
      transfersRows = transfersRes.rows;
    }

    const itemsRes = await pool.query(
      `select ti.transfer_id::text as "transferId",
              ti.variant_id::text as "variantId",
              v.sku,
              v.style_name as "styleName",
              v.photo_url as "photoUrl",
              v.mrp::float8 as mrp,
              ti.sent_qty as "sentQty",
              ti.received_qty as "receivedQty",
              coalesce(ti.sent_qty, ti.received_qty, 0) as qty,
              ti.discrepancy_note as "discrepancyNote"
       from transfer_items ti
       left join variants v on v.id::text = ti.variant_id::text`
    );

    const itemsByTransfer = new Map<string, typeof itemsRes.rows>();
    for (const item of itemsRes.rows) {
      const key = String(item.transferId);
      const list = itemsByTransfer.get(key) ?? [];
      list.push(item);
      itemsByTransfer.set(key, list);
    }

    const transfers = transfersRows.map((tr) => ({
      ...tr,
      items: itemsByTransfer.get(String(tr.id)) ?? [],
    }));

    return NextResponse.json({ transfers });
  } catch (err) {
    console.error('[/api/transfers] GET error:', err);
    return NextResponse.json({ transfers: [] }, { status: 500 });
  }
}