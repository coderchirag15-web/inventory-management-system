import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { emitDualStoreTransferNotifications } from '@/lib/transferNotifications';

interface DispatchBody {
  id?: string;
  transferId?: string;
  fromStoreId?: string;
  toStoreId?: string;
  carrier?: string;
  notes?: string;
  actorRole?: string;
  items?: Array<{
    variantId?: string;
    sku?: string;
    sentQty?: number;
    qty?: number;
  }>;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveStoreId(
  client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<{ id: string }> }> },
  rawInput?: string
): Promise<string | null> {
  const raw = (rawInput || '').trim();
  if (!raw) return null;

  const lower = raw.toLowerCase();
  const token = lower
    .replace(/^store[-_\s]+/, '')
    .replace(/\b(boutique|studio|store)\b/g, '')
    .trim();

  const colsRes = await client.query<{ column_name: string }>(
    `select column_name
     from information_schema.columns
     where table_schema = 'public'
       and table_name = 'stores'`
  );
  const storeCols = new Set(colsRes.rows.map((r) => r.column_name));

  const conditions: string[] = ['lower(id::text) = $1'];
  if (storeCols.has('code')) conditions.push('lower(code) = $1');
  if (storeCols.has('slug')) conditions.push('lower(slug) = $1');
  if (storeCols.has('name')) conditions.push('lower(name) = $1');

  const exact = await client.query(
    `select id::text as id
     from stores
     where ${conditions.join(' or ')}
     limit 1`,
    [lower]
  );
  if (exact.rows[0]?.id) return exact.rows[0].id;

  if (token) {
    const fuzzyConditions: string[] = ['lower(id::text) like $1'];
    if (storeCols.has('code')) fuzzyConditions.push('lower(code) like $1');
    if (storeCols.has('slug')) fuzzyConditions.push('lower(slug) like $1');
    if (storeCols.has('name')) fuzzyConditions.push('lower(name) like $1');

    const fuzzy = await client.query(
      `select id::text as id
       from stores
       where ${fuzzyConditions.join(' or ')}
       limit 1`,
      [`%${token}%`]
    );
    if (fuzzy.rows[0]?.id) return fuzzy.rows[0].id;
  }

  return null;
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as DispatchBody;
  const existingId = String(body.transferId ?? body.id ?? '').trim();

  const client = await pool.connect();
  try {
    await client.query('begin');

    // Case 1: Dispatch an existing APPROVED challan by id or challan_no
    if (existingId && (!body.fromStoreId || !body.toStoreId)) {
      const existingRes = await client.query<{
        id: string;
        challanNo: string;
        fromStoreId: string;
        toStoreId: string;
        status: string;
      }>(
        `select id::text as id,
                challan_no as "challanNo",
                from_store_id::text as "fromStoreId",
                to_store_id::text as "toStoreId",
                status
         from transfers
         where id::text = $1 or challan_no = $1
         limit 1`,
        [existingId]
      );

      if (existingRes.rowCount === 0) {
        await client.query('rollback');
        return NextResponse.json(
          { error: 'Transfer challan not found.' },
          { status: 404 }
        );
      }

      const row = existingRes.rows[0];
      const updated = await client.query<{
        id: string;
        challanNo: string;
        status: string;
      }>(
        `update transfers
         set status = 'DISPATCHED'
         where id::text = $1
         returning id::text as id,
                   challan_no as "challanNo",
                   status`,
        [row.id]
      );

      await emitDualStoreTransferNotifications(client, {
        event: 'DISPATCHED',
        transferId: row.id,
        challanNo: row.challanNo,
        fromStoreId: row.fromStoreId,
        toStoreId: row.toStoreId,
        actorStoreId: row.fromStoreId,
      });

      await client.query('commit');
      return NextResponse.json({ ok: true, transfer: updated.rows[0] });
    }

    // Case 2: Create a new challan
    const rawFrom = body.fromStoreId;
    const rawTo = body.toStoreId;

    if (!rawFrom?.trim() || !rawTo?.trim()) {
      await client.query('rollback');
      return NextResponse.json(
        { error: 'Both source and destination stores are required.' },
        { status: 400 }
      );
    }

    const fromStoreId = await resolveStoreId(client, rawFrom);
    const toStoreId = await resolveStoreId(client, rawTo);

    if (!fromStoreId || !toStoreId) {
      await client.query('rollback');
      return NextResponse.json(
        {
          error: `Unknown store mapping: from="${rawFrom}" -> ${fromStoreId ?? 'null'}, to="${rawTo}" -> ${toStoreId ?? 'null'}.`,
        },
        { status: 400 }
      );
    }

    if (fromStoreId === toStoreId) {
      await client.query('rollback');
      return NextResponse.json(
        { error: 'Source and destination stores must be different.' },
        { status: 400 }
      );
    }

    const tblRes = await client.query<{ table_name: string }>(
      `select table_name
       from information_schema.tables
       where table_schema = 'public'
         and table_name in ('transfers', 'transfer_challans')
       order by case when table_name = 'transfers' then 0 else 1 end
       limit 1`
    );
    const tableName = tblRes.rows[0]?.table_name ?? 'transfers';

    const colsRes = await client.query<{ column_name: string; data_type: string }>(
      `select column_name, data_type
       from information_schema.columns
       where table_schema = 'public'
         and table_name = $1`,
      [tableName]
    );
    const colTypes = new Map(colsRes.rows.map((r) => [r.column_name, r.data_type]));

    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) {
      await client.query('rollback');
      return NextResponse.json(
        { error: 'At least one item is required to create a challan.' },
        { status: 400 }
      );
    }

    const challanNo = `TR-${Math.floor(100 + Math.random() * 900)}-${Date.now()
      .toString()
      .slice(-4)}`;

    const insertCols: string[] = [];
    const insertVals: unknown[] = [];
    const placeholders: string[] = [];

    const pushCol = (c: string, v: unknown, castUuid = false) => {
      insertCols.push(c);
      insertVals.push(v);
      placeholders.push(castUuid ? `$${insertVals.length}::uuid` : `$${insertVals.length}`);
    };

    if (colTypes.has('challan_no')) pushCol('challan_no', challanNo);
    if (colTypes.has('from_store_id')) {
      pushCol('from_store_id', fromStoreId, colTypes.get('from_store_id') === 'uuid');
    }
    if (colTypes.has('to_store_id')) {
      pushCol('to_store_id', toStoreId, colTypes.get('to_store_id') === 'uuid');
    }
    if (colTypes.has('status')) pushCol('status', 'PENDING_APPROVAL');
    if (colTypes.has('carrier') && body.carrier) pushCol('carrier', body.carrier);
    if (colTypes.has('notes') && body.notes) pushCol('notes', body.notes);

    const createdRes = await client.query<{ id: string; challanNo: string; status: string }>(
      `insert into ${tableName} (${insertCols.join(', ')})
       values (${placeholders.join(', ')})
       returning id::text as id,
                 challan_no as "challanNo",
                 status`,
      insertVals
    );
    const created = createdRes.rows[0];

    const summaryParts: string[] = [];
    for (const item of rawItems) {
      const qty = Math.max(1, Math.floor(Number(item.sentQty ?? item.qty ?? 1) || 1));
      let variantId = String(item.variantId ?? '').trim();
      const sku = String(item.sku ?? '').trim().toUpperCase();

      if (!variantId && sku) {
        const vRes = await client.query<{ id: string }>(
          `select id::text as id from variants where upper(sku) = $1 limit 1`,
          [sku]
        );
        variantId = vRes.rows[0]?.id ?? '';
      }

      summaryParts.push(`${qty} × ${sku || variantId || 'ITEM'}`);

      if (variantId && UUID_RE.test(variantId) && UUID_RE.test(created.id)) {
        await client.query('savepoint sp_item');
        try {
          await client.query(
            `insert into transfer_items (transfer_id, variant_id, sent_qty, received_qty)
             values ($1::uuid, $2::uuid, $3, 0)`,
            [created.id, variantId, qty]
          );
          await client.query('release savepoint sp_item');
        } catch {
          await client.query('rollback to savepoint sp_item');
        }
      }
    }

    await emitDualStoreTransferNotifications(client, {
      event: 'CREATED',
      transferId: created.id,
      challanNo: created.challanNo || challanNo,
      fromStoreId,
      toStoreId,
      actorStoreId: fromStoreId,
      itemSummary: summaryParts.join(', '),
    });

    await client.query('commit');

    return NextResponse.json({
      ok: true,
      transfer: {
        id: created.id,
        challanNo: created.challanNo || challanNo,
        fromStoreId,
        toStoreId,
        status: created.status || 'PENDING_APPROVAL',
      },
    });
  } catch (err) {
    await client.query('rollback').catch(() => {});
    const message = err instanceof Error ? err.message : 'Failed to create challan.';
    console.error('[/api/transfers/dispatch] POST error:', err);
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}