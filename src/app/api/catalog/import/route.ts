import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

interface ImportRow {
  sku: string;
  styleName: string;
  category?: string;
  color: string;
  size: 'XS' | 'S' | 'M' | 'L' | 'XL' | 'OS';
  mrp: number;
  hsnCode?: string;
  gstPercent?: number;
  storeId: string;
  qty: number;
  actorRole?: string;
}

export async function POST(req: Request) {
  const client = await pool.connect();
  try {
    const body = (await req.json()) as { rows: ImportRow[]; actorRole?: string };
    if (!Array.isArray(body.rows) || body.rows.length === 0) {
      return NextResponse.json({ error: 'No rows provided for import.' }, { status: 400 });
    }

    await client.query('BEGIN');
    let importedCount = 0;

    for (const row of body.rows) {
      const sku = (row.sku || '').trim().toUpperCase();
      const qty = Math.floor(Number(row.qty));
      if (!sku || !row.styleName?.trim() || !row.storeId || qty <= 0) {
        continue;
      }

      const varRes = await client.query(
        `insert into variants (sku, style_name, category, color, size, mrp, hsn_code, gst_percent)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         on conflict (sku) do update set
           style_name = excluded.style_name,
           category = excluded.category,
           color = excluded.color,
           size = excluded.size,
           mrp = excluded.mrp,
           hsn_code = excluded.hsn_code,
           gst_percent = excluded.gst_percent
         returning id`,
        [
          sku,
          row.styleName.trim(),
          (row.category || 'Festive').trim(),
          (row.color || 'Assorted').trim(),
          row.size || 'M',
          Number(row.mrp) || 0,
          (row.hsnCode || '6204').trim(),
          Number(row.gstPercent) || 12,
        ]
      );

      const variantId: string = varRes.rows[0].id;

      await client.query(
        `insert into inventory (store_id, variant_id, available_qty, in_transit_qty)
         values ($1, $2, $3, 0)
         on conflict (store_id, variant_id)
         do update set available_qty = inventory.available_qty + excluded.available_qty, updated_at = now()`,
        [row.storeId, variantId, qty]
      );

      await client.query(
        `insert into stock_movements (movement_type, store_id, variant_id, delta_qty, reference_code, actor_role)
         values ('OPENING_STOCK', $1, $2, $3, 'CSV-BULK-IMPORT', $4)`,
        [row.storeId, variantId, qty, row.actorRole ?? body.actorRole ?? 'OWNER_ADMIN']
      );

      importedCount += 1;
    }

    await client.query('COMMIT');
    return NextResponse.json({ ok: true, importedCount });
  } catch (err) {
    await client.query('ROLLBACK');
    const message = err instanceof Error ? err.message : 'Bulk import failed.';
    return NextResponse.json({ error: message }, { status: 400 });
  } finally {
    client.release();
  }
}