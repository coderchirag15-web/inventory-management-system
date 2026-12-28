import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

export const runtime = 'nodejs';

const MAX_DATA_URL_LENGTH = 950_000;

interface ImportRow {
  sku: string;
  styleName: string;
  category?: string;
  color?: string;
  size?: string;
  mrp: number;
  hsnCode?: string;
  gstPercent?: number;
  photoUrl?: string | null;
  storeId: string;
  qty: number;
  actorRole?: string;
}

function normalizeStoreId(rawStore: string): string {
  const s = (rawStore || '').trim().toLowerCase();
  if (!s) return 'store-mum';
  if (s === 'store-mum' || s.includes('mum') || s.includes('bombay')) return 'store-mum';
  if (s === 'store-del' || s.includes('del') || s.includes('noida')) return 'store-del';
  if (s === 'store-vad' || s.includes('vad') || s.includes('baroda')) return 'store-vad';
  return rawStore.trim();
}

function sanitizePhotoUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('blob:')) return null;
  if (trimmed.startsWith('data:image/')) {
    return trimmed.length <= MAX_DATA_URL_LENGTH ? trimmed : null;
  }
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  return null;
}

export async function POST(req: Request) {
  const client = await pool.connect();
  try {
    const body = (await req.json()) as {
      rows?: ImportRow[];
      actorRole?: string;
    };

    if (!Array.isArray(body.rows) || body.rows.length === 0) {
      return NextResponse.json(
        { error: 'No rows provided for import.' },
        { status: 400 }
      );
    }

    await client.query('BEGIN');
    let importedCount = 0;

    for (const row of body.rows) {
      const sku = (row.sku || '').trim().toUpperCase();
      const styleName = (row.styleName || '').trim();
      const storeId = normalizeStoreId(row.storeId || '');
      const qty = Math.floor(Number(row.qty));

      if (!sku || !styleName || !storeId || !Number.isFinite(qty) || qty <= 0) {
        continue;
      }

      const safePhotoUrl = sanitizePhotoUrl(row.photoUrl);
      const actorRole = row.actorRole ?? body.actorRole ?? 'OWNER_ADMIN';

      const varRes = await client.query<{ id: string }>(
        `insert into variants (
           sku, style_name, category, color, size, mrp, hsn_code, gst_percent, photo_url
         )
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         on conflict (sku) do update set
           style_name = excluded.style_name,
           category = excluded.category,
           color = excluded.color,
           size = excluded.size,
           mrp = excluded.mrp,
           hsn_code = excluded.hsn_code,
           gst_percent = excluded.gst_percent,
           photo_url = coalesce(excluded.photo_url, variants.photo_url)
         returning id`,
        [
          sku,
          styleName,
          (row.category || 'Festive').trim(),
          (row.color || 'Assorted').trim(),
          (row.size || 'OS').trim().toUpperCase(),
          Number.isFinite(Number(row.mrp)) ? Number(row.mrp) : 0,
          (row.hsnCode || '6204').trim(),
          Number.isFinite(Number(row.gstPercent)) ? Number(row.gstPercent) : 12,
          safePhotoUrl,
        ]
      );

      const variantId = varRes.rows[0].id;

      await client.query(
        `insert into inventory (store_id, variant_id, available_qty, in_transit_qty)
         values ($1, $2, $3, 0)
         on conflict (store_id, variant_id)
         do update set
           available_qty = inventory.available_qty + excluded.available_qty,
           updated_at = now()`,
        [storeId, variantId, qty]
      );

      await client.query(
        `insert into stock_movements (
           movement_type, store_id, variant_id, delta_qty, reference_code, actor_role
         )
         values ('OPENING_STOCK', $1, $2, $3, 'CSV-BULK-IMPORT', $4)`,
        [storeId, variantId, qty, actorRole]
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