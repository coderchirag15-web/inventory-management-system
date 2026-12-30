import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requireRole } from '@/lib/apiAuth';

interface SalePayload {
  storeId: string;
  sku: string;
  type: 'SALE' | 'RETURN';
  qty: number;
  paymentMode?: 'UPI' | 'CARD' | 'CASH';
  reference?: string;
  actorRole?: string;
}

interface StoreRow {
  id: string;
  name: string;
  city?: string | null;
}

function normalizeKey(raw: string): string {
  return (raw || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function resolveStoreRow(
  client: { query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[]; rowCount: number | null }> },
  requestedStoreId: string
): Promise<StoreRow | null> {
  const res = await client.query<StoreRow>(
    `select trim(id) as id, name, city from public.stores order by name`
  );
  const stores = res.rows || [];
  if (stores.length === 0) return null;

  const reqNorm = normalizeKey(requestedStoreId);

  // 1. Exact ID match
  const exact = stores.find((s) => normalizeKey(s.id) === reqNorm);
  if (exact) return exact;

  // 2. Alias / city / name match for renamed branches
  const aliasHints: Record<string, string[]> = {
    storemum: ['storemum', 'mum', 'mumbai', 'hyd', 'hyderabad'],
    storedel: ['storedel', 'del', 'delhi', 'vadodara'],
    storevad: ['storevad', 'vad', 'baroda', 'vadodara', 'boutique'],
  };

  const hints = aliasHints[reqNorm] ?? [reqNorm];
  const matched = stores.find((s) => {
    const hay = `${normalizeKey(s.id)} ${normalizeKey(s.name)} ${normalizeKey(s.city || '')}`;
    return hints.some((h) => h && hay.includes(h));
  });
  if (matched) return matched;

  // 3. Fallback to Vadodara Boutique if present, else first store
  return (
    stores.find((s) => normalizeKey(s.name).includes('boutique')) ??
    stores[0] ??
    null
  );
}

export async function POST(req: Request) {
  const auth = await requireRole(['OWNER_ADMIN', 'STORE_MANAGER', 'STORE_STAFF']);
  if (!auth.ok) return auth.response;

  const client = await pool.connect();
  try {
    const body = (await req.json()) as SalePayload;
    const qty = Math.floor(Number(body.qty));
    const sku = (body.sku || '').trim().toUpperCase();
    const paymentMode =
      body.paymentMode === 'CARD' || body.paymentMode === 'CASH' ? body.paymentMode : 'UPI';

    if (!body.storeId || !sku || qty <= 0 || (body.type !== 'SALE' && body.type !== 'RETURN')) {
      return NextResponse.json({ error: 'Invalid sale or return payload.' }, { status: 400 });
    }

    await client.query('BEGIN');

    const storeRow = await resolveStoreRow(client, body.storeId);
    if (!storeRow) {
      throw new Error('No stores found in database. Please seed public.stores first.');
    }
    const storeId = storeRow.id;
    const storeLabel = storeRow.name || storeId;

    const varRes = await client.query<{ id: string }>(
      `select id from variants where upper(sku) = $1`,
      [sku]
    );
    if (varRes.rowCount === 0) {
      throw new Error(`SKU ${sku} not found.`);
    }
    const variantId: string = varRes.rows[0].id;

    let stockAfter = 0;

    if (body.type === 'SALE') {
      const upd = await client.query<{ available_qty: number }>(
        `update inventory
         set available_qty = available_qty - $1, updated_at = now()
         where store_id = $2 and variant_id = $3 and available_qty >= $1
         returning available_qty`,
        [qty, storeId, variantId]
      );
      if (upd.rowCount === 0) {
        throw new Error(`Insufficient stock for ${sku} at ${storeLabel}.`);
      }
      stockAfter = Number(upd.rows[0]?.available_qty ?? 0);
    } else {
      const ret = await client.query<{ available_qty: number }>(
        `insert into inventory (store_id, variant_id, available_qty, in_transit_qty)
         values ($1, $2, $3, 0)
         on conflict (store_id, variant_id)
         do update set available_qty = inventory.available_qty + excluded.available_qty, updated_at = now()
         returning available_qty`,
        [storeId, variantId, qty]
      );
      stockAfter = Number(ret.rows[0]?.available_qty ?? 0);
    }

    const delta = body.type === 'SALE' ? -qty : qty;
    const trimmedRef = (body.reference || '').trim();
    const baseRef = trimmedRef || (body.type === 'SALE' ? 'COUNTER_SALE' : 'CUSTOMER_RETURN');
    const refWithMode = `${baseRef} • [${paymentMode}]`;

    await client.query(
      `insert into stock_movements (movement_type, store_id, variant_id, delta_qty, reference_code, actor_role)
       values ($1, $2, $3, $4, $5, $6)`,
      [body.type, storeId, variantId, delta, refWithMode, body.actorRole ?? auth.role]
    );

    const title = body.type === 'RETURN' ? `Customer Return — ${sku}` : `Counter Sale — ${sku}`;
    const message =
      body.type === 'RETURN'
        ? `${qty} × ${sku} restocked at ${storeLabel} (${paymentMode}${trimmedRef ? `, ${trimmedRef}` : ''}). Stock after: ${stockAfter}.`
        : `${qty} × ${sku} sold at ${storeLabel} (${paymentMode}${trimmedRef ? `, ${trimmedRef}` : ''}). Stock after: ${stockAfter}.`;

    await client.query('savepoint sp_sales_notif');
    try {
      const colsRes = await client.query<{ column_name: string }>(
        `select column_name
         from information_schema.columns
         where table_schema = 'public'
           and table_name = 'notifications'`
      );
      const cols = new Set(colsRes.rows.map((r) => r.column_name));

      const insertCols: string[] = ['title', 'message'];
      const insertVals: unknown[] = [title, message];

      if (cols.has('recipient_role')) {
        insertCols.push('recipient_role');
        insertVals.push('OWNER_ADMIN');
      }
      if (cols.has('recipient_store_id')) {
        insertCols.push('recipient_store_id');
        insertVals.push(storeId);
      }
      if (cols.has('store_id')) {
        insertCols.push('store_id');
        insertVals.push(storeId);
      }
      if (cols.has('is_read')) {
        insertCols.push('is_read');
        insertVals.push(false);
      }
      if (cols.has('created_at')) {
        insertCols.push('created_at');
        insertVals.push(new Date().toISOString());
      }

      const placeholders = insertVals.map((_, i) => `$${i + 1}`).join(', ');
      await client.query(
        `insert into public.notifications (${insertCols.join(', ')}) values (${placeholders})`,
        insertVals
      );
      await client.query('release savepoint sp_sales_notif');
    } catch (notifErr) {
      console.error('[/api/sales] notification insert skipped:', notifErr);
      await client.query('rollback to savepoint sp_sales_notif');
    }

    await client.query('COMMIT');
    return NextResponse.json({
      ok: true,
      storeId,
      storeName: storeLabel,
      sku,
      type: body.type,
      deltaQty: delta,
      stockAfter,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[/api/sales] error:', err);
    const message = err instanceof Error ? err.message : 'Transaction failed.';
    return NextResponse.json({ error: message }, { status: 400 });
  } finally {
    client.release();
  }
}