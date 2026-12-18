import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { pool } from '@/lib/db';

export async function GET() {
  return NextResponse.json({
    ok: true,
    route: '/api/transfers/dispatch',
    message: 'Challan creation endpoint active.',
  });
}

async function getCallerProfile() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  const cookieStore = await cookies();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll() {},
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const res = await pool.query(
    `select id, role, trim(store_id) as "storeId" from profiles where id = $1 limit 1`,
    [user.id]
  );
  return res.rows[0] ?? null;
}

async function resolveCanonicalStore(
  client: import('pg').PoolClient,
  rawId: string
): Promise<{ id: string; name: string } | null> {
  const clean = rawId.trim().toLowerCase();
  if (!clean) return null;

  const direct = await client.query(
    `select id, name from stores where lower(trim(id)) = $1 limit 1`,
    [clean]
  );
  if (direct.rows[0]) return direct.rows[0];

  const keyword = clean.includes('mum')
    ? '%mumbai%'
    : clean.includes('del')
    ? '%delhi%'
    : clean.includes('vad')
    ? '%vadodara%'
    : `%${clean}%`;

  const fuzzy = await client.query(
    `select id, name from stores where lower(name) like $1 limit 1`,
    [keyword]
  );
  return fuzzy.rows[0] ?? null;
}

export async function POST(request: Request) {
  const caller = await getCallerProfile();
  if (!caller || (caller.role !== 'OWNER_ADMIN' && caller.role !== 'STORE_MANAGER')) {
    return NextResponse.json(
      { error: 'Only Owner / HQ Admin or Store Manager can create challans.' },
      { status: 403 }
    );
  }

  const body = await request.json();
  const rawFrom = String(body.fromStoreId || '');
  const rawTo = String(body.toStoreId || '');
  const carrier = String(body.carrier || '').trim() || 'Courier';
  const items = Array.isArray(body.items) ? body.items : [];

  const client = await pool.connect();
  try {
    const fromStore = await resolveCanonicalStore(client, rawFrom);
    const toStore = await resolveCanonicalStore(client, rawTo);

    if (!fromStore || !toStore || fromStore.id === toStore.id || items.length === 0) {
      return NextResponse.json(
        { error: `Invalid transfer stores (${rawFrom} -> ${rawTo}) or empty items.` },
        { status: 400 }
      );
    }

    if (caller.role === 'STORE_MANAGER' && caller.storeId) {
      const callerStore = await resolveCanonicalStore(client, caller.storeId);
      if (callerStore && callerStore.id !== fromStore.id) {
        return NextResponse.json(
          { error: `You can only create challans from ${callerStore.name}.` },
          { status: 403 }
        );
      }
    }

    await client.query('BEGIN');

    const countRes = await client.query(`select count(*)::int as cnt from transfers`);
    const nextNum = 101 + (countRes.rows[0]?.cnt ?? 0);
    const challanNo = `TR-${nextNum}`;

    // Stage 1: Created as PENDING_APPROVAL (stock is deducted only when sending store clicks Dispatch)
    const trRes = await client.query(
      `insert into transfers (challan_no, from_store_id, to_store_id, status, carrier, dispatched_at)
       values ($1, $2, $3, 'PENDING_APPROVAL', $4, now())
       returning id, challan_no as "challanNo", from_store_id as "fromStoreId",
                 to_store_id as "toStoreId", status, carrier, dispatched_at as "dispatchedAt"`,
      [challanNo, fromStore.id, toStore.id, carrier]
    );
    const transfer = trRes.rows[0];

    let totalPieces = 0;

    for (const item of items) {
      const qty = Math.max(0, Math.floor(Number(item.sentQty ?? item.qty) || 0));
      if (qty <= 0) continue;

      let resolvedVariantId = item.variantId ? String(item.variantId).trim() : '';
      if (item.sku) {
        const skuLookup = await client.query(
          `select id from variants where lower(trim(sku)) = $1 limit 1`,
          [String(item.sku).trim().toLowerCase()]
        );
        if (skuLookup.rows[0]?.id) {
          resolvedVariantId = skuLookup.rows[0].id;
        }
      }
      if (!resolvedVariantId) continue;

      totalPieces += qty;

      await client.query(
        `insert into transfer_items (transfer_id, variant_id, sent_qty, received_qty)
         values ($1, $2, $3, 0)`,
        [transfer.id, resolvedVariantId, qty]
      );
    }

    const creatorLabel =
      caller.role === 'OWNER_ADMIN' ? 'Owner / HQ' : `${fromStore.name} Manager`;
    const isFromVadodara = fromStore.name.toLowerCase().includes('vadodara');
    const isToVadodara = toStore.name.toLowerCase().includes('vadodara');

    // 1. Notify Receiving Store (can_approve = true -> Approve Challan)
    await client.query(
      `insert into notifications (title, message, transfer_id, recipient_role, recipient_store_id, can_approve, is_read)
       values ($1, $2, $3, $4, $5, true, false)`,
      [
        `Step 1 — Approval Required: Challan #${challanNo} (${fromStore.name} → ${toStore.name})`,
        `${creatorLabel} created Challan #${challanNo} (${totalPieces} pcs). Approve this challan so ${fromStore.name} can dispatch it.`,
        transfer.id,
        isToVadodara ? 'OWNER_ADMIN' : 'STORE_MANAGER',
        isToVadodara ? null : toStore.id,
      ]
    );

    // 2. Notify Sending Store (can_approve = false -> View Only until approved)
    await client.query(
      `insert into notifications (title, message, transfer_id, recipient_role, recipient_store_id, can_approve, is_read)
       values ($1, $2, $3, $4, $5, false, false)`,
      [
        `Challan #${challanNo} Created (${fromStore.name} → ${toStore.name})`,
        `Challan #${challanNo} (${totalPieces} pcs) sent to ${toStore.name} for approval. Dispatch unlocks once ${toStore.name} approves.`,
        transfer.id,
        isFromVadodara ? 'OWNER_ADMIN' : 'STORE_MANAGER',
        isFromVadodara ? null : fromStore.id,
      ]
    );

    // 3. If transfer is between Mumbai <-> Delhi, also notify Owner HQ (View Only)
    if (!isFromVadodara && !isToVadodara) {
      await client.query(
        `insert into notifications (title, message, transfer_id, recipient_role, recipient_store_id, can_approve, is_read)
         values ($1, $2, $3, 'OWNER_ADMIN', null, false, false)`,
        [
          `Challan #${challanNo} Created (${fromStore.name} → ${toStore.name})`,
          `${fromStore.name} created Challan #${challanNo} (${totalPieces} pcs) for ${toStore.name}. Awaiting ${toStore.name} approval.`,
          transfer.id,
        ]
      );
    }

    await client.query('COMMIT');

    return NextResponse.json({
      transfer: {
        ...transfer,
        items: items.map((i: { variantId?: string; sentQty?: number; qty?: number }) => ({
          variantId: i.variantId ?? '',
          sentQty: Number(i.sentQty ?? i.qty ?? 0),
          receivedQty: 0,
        })),
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[/api/transfers/dispatch] error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create challan' },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}