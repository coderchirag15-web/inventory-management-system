import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import type { PoolClient } from 'pg';
import { pool } from '@/lib/db';
import { requireRole } from '@/lib/apiAuth';
import { sendArrivalAlerts } from '@/lib/alerts';

interface VerifiedLineInput {
  variantId: string;
  sentQty: number;
  receivedQty: number;
  discrepancyNote?: string;
}

async function getCallerStoreId(): Promise<string | null> {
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
    `select lower(trim(store_id)) as "storeId" from profiles where id = $1 limit 1`,
    [user.id]
  );
  return res.rows[0]?.storeId ?? null;
}

async function insertReceiptNotificationOnce(
  client: PoolClient,
  params: {
    title: string;
    message: string;
    transferId: string;
    recipientRole: 'OWNER_ADMIN' | 'STORE_MANAGER';
    recipientStoreId: string | null;
  }
) {
  await client.query(
    `insert into notifications (
       title, message, transfer_id, recipient_role, recipient_store_id, can_approve, is_read
     )
     values ($1, $2, $3, $4, $5, false, false)
     on conflict (transfer_id, recipient_role, coalesce(recipient_store_id, ''), title)
     do nothing`,
    [
      params.title,
      params.message,
      params.transferId,
      params.recipientRole,
      params.recipientStoreId,
    ]
  );
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(['OWNER_ADMIN', 'STORE_MANAGER']);
  if (!auth.ok) return auth.response;

  const callerStoreId = await getCallerStoreId();

  const client = await pool.connect();
  try {
    const { id } = await context.params;
    const body = (await req.json()) as { items: VerifiedLineInput[]; actorRole?: string };

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json({ error: 'No verified items provided.' }, { status: 400 });
    }

    await client.query('BEGIN');

    const trRes = await client.query(
      `select id, challan_no, lower(trim(from_store_id)) as from_store_id,
              lower(trim(to_store_id)) as to_store_id, status
       from transfers where id = $1 or challan_no = $1 limit 1`,
      [id]
    );
    if (trRes.rowCount === 0) {
      throw new Error('Transfer challan not found.');
    }

    const transfer = trRes.rows[0];

    const isReceivingManager =
      auth.role === 'STORE_MANAGER' && callerStoreId === transfer.to_store_id;
    const isVadodaraOwnerReceipt =
      auth.role === 'OWNER_ADMIN' && transfer.to_store_id === 'vadodara';

    if (!isReceivingManager && !isVadodaraOwnerReceipt) {
      await client.query('ROLLBACK');
      return NextResponse.json(
        {
          error: `Access denied: Only the receiving authority for ${transfer.to_store_id.toUpperCase()} can approve this challan.`,
        },
        { status: 403 }
      );
    }

    if (transfer.status === 'RECEIVED') {
      throw new Error('Transfer challan has already been received.');
    }

    const [fromRes, toRes] = await Promise.all([
      client.query(`select name from stores where lower(id) = $1 limit 1`, [
        transfer.from_store_id,
      ]),
      client.query(`select name from stores where lower(id) = $1 limit 1`, [
        transfer.to_store_id,
      ]),
    ]);
    const fromName: string = fromRes.rows[0]?.name ?? transfer.from_store_id;
    const toName: string = toRes.rows[0]?.name ?? transfer.to_store_id;

    let totalReceived = 0;
    let hasDiscrepancy = false;

    for (const line of body.items) {
      const sentQty = Math.max(0, Math.floor(Number(line.sentQty)));
      const receivedQty = Math.max(0, Math.floor(Number(line.receivedQty)));
      const note = (line.discrepancyNote || '').trim() || null;

      if (receivedQty < sentQty || note) {
        hasDiscrepancy = true;
      }
      totalReceived += receivedQty;

      await client.query(
        `update transfer_items
         set received_qty = $1, discrepancy_note = $2
         where transfer_id = $3 and variant_id = $4`,
        [receivedQty, note, transfer.id, line.variantId]
      );

      await client.query(
        `insert into inventory (store_id, variant_id, available_qty, in_transit_qty)
         values ($1, $2, $3, 0)
         on conflict (store_id, variant_id)
         do update set
           in_transit_qty = greatest(0, inventory.in_transit_qty - $4),
           available_qty = inventory.available_qty + $3,
           updated_at = now()`,
        [transfer.to_store_id, line.variantId, receivedQty, sentQty]
      );

      if (receivedQty > 0) {
        await client.query(
          `insert into stock_movements (movement_type, store_id, variant_id, delta_qty, reference_code, actor_role)
           values ('TRANSFER_IN', $1, $2, $3, $4, $5)`,
          [
            transfer.to_store_id,
            line.variantId,
            receivedQty,
            `CHALLAN #${transfer.challan_no}`,
            auth.role,
          ]
        );
      }
    }

    await client.query(
      `update transfers set status = 'RECEIVED', received_at = now() where id = $1`,
      [transfer.id]
    );

    const approverLabel =
      auth.role === 'OWNER_ADMIN' ? 'Owner / HQ' : `${toName} Store Manager`;
    const title = `Challan #${transfer.challan_no} Approved & Received at ${toName}`;
    const message = `${approverLabel} approved +${totalReceived} units from ${fromName}.${
      hasDiscrepancy ? ' Discrepancy flagged—review challan.' : ''
    }`;

    const notifiedKeys = new Set<string>();
    const notifyOnce = async (
      recipientRole: 'OWNER_ADMIN' | 'STORE_MANAGER',
      recipientStoreId: string | null
    ) => {
      const key = `${recipientRole}:${recipientStoreId ?? ''}`;
      if (notifiedKeys.has(key)) return;
      notifiedKeys.add(key);

      await insertReceiptNotificationOnce(client, {
        title,
        message,
        transferId: transfer.id,
        recipientRole,
        recipientStoreId,
      });
    };

    await notifyOnce('OWNER_ADMIN', null);
    if (transfer.from_store_id !== 'vadodara') {
      await notifyOnce('STORE_MANAGER', transfer.from_store_id);
    }
    if (transfer.to_store_id !== 'vadodara') {
      await notifyOnce('STORE_MANAGER', transfer.to_store_id);
    }

    await client.query('COMMIT');
    void sendArrivalAlerts({ title, message });

    return NextResponse.json({ ok: true, challanNo: transfer.challan_no, totalReceived });
  } catch (err) {
    await client.query('ROLLBACK');
    const message = err instanceof Error ? err.message : 'Failed to confirm receipt.';
    return NextResponse.json({ error: message }, { status: 400 });
  } finally {
    client.release();
  }
}