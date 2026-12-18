import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

export async function GET() {
  try {
    const transfersRes = await pool.query(
      `select id,
              challan_no as "challanNo",
              from_store_id as "fromStoreId",
              to_store_id as "toStoreId",
              status,
              carrier,
              dispatched_at as "dispatchedAt",
              received_at as "receivedAt"
       from transfer_challans
       order by dispatched_at desc`
    );

    const itemsRes = await pool.query(
      `select transfer_id as "transferId",
              variant_id as "variantId",
              sent_qty as "sentQty",
              received_qty as "receivedQty",
              discrepancy_note as "discrepancyNote"
       from transfer_items`
    );

    const itemsByTransfer = new Map<string, typeof itemsRes.rows>();
    for (const item of itemsRes.rows) {
      const list = itemsByTransfer.get(item.transferId) ?? [];
      list.push({
        variantId: item.variantId,
        sentQty: item.sentQty,
        receivedQty: item.receivedQty,
        discrepancyNote: item.discrepancyNote,
      });
      itemsByTransfer.set(item.transferId, list);
    }

    const transfers = transfersRes.rows.map((tr) => ({
      ...tr,
      items: itemsByTransfer.get(tr.id) ?? [],
    }));

    return NextResponse.json({ transfers });
  } catch (err) {
    console.error('[/api/transfers] GET error:', err);
    return NextResponse.json({ transfers: [] }, { status: 500 });
  }
}