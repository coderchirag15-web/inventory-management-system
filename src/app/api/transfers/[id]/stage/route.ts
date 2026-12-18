import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import type { PoolClient } from 'pg';
import { pool } from '@/lib/db';

async function getCaller() {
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
    `select id, role, lower(trim(store_id)) as "storeId" from profiles where id = $1 limit 1`,
    [user.id]
  );
  return res.rows[0] ?? null;
}

function matchesStore(userStoreId: string | null, targetStoreId: string): boolean {
  const u = (userStoreId ?? '').toLowerCase();
  const t = (targetStoreId ?? '').toLowerCase();
  if (!u || !t) return false;
  if (u === t) return true;
  if (u.includes('mum') && t.includes('mum')) return true;
  if (u.includes('del') && t.includes('del')) return true;
  if (u.includes('vad') && t.includes('vad')) return true;
  return false;
}

async function insertNotificationOnce(
  client: PoolClient,
  params: {
    title: string;
    message: string;
    transferId: string;
    recipientRole: 'OWNER_ADMIN' | 'STORE_MANAGER';
    recipientStoreId: string | null;
    canApprove: boolean;
  }
) {
  await client.query(
    `insert into notifications (
       title, message, transfer_id, recipient_role, recipient_store_id, can_approve, is_read
     )
     values ($1, $2, $3, $4, $5, $6, false)
     on conflict (transfer_id, recipient_role, coalesce(recipient_store_id, ''), title)
     do nothing`,
    [
      params.title,
      params.message,
      params.transferId,
      params.recipientRole,
      params.recipientStoreId,
      params.canApprove,
    ]
  );
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await getCaller();
  if (!caller || (caller.role !== 'OWNER_ADMIN' && caller.role !== 'STORE_MANAGER')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const { id } = await context.params;
  const body = (await req.json()) as { action?: 'APPROVE' | 'DISPATCH' };
  const action = body.action;

  if (action !== 'APPROVE' && action !== 'DISPATCH') {
    return NextResponse.json({ error: 'Invalid stage action' }, { status: 400 });
  }

  const client = await pool.connect();
  try {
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
    const [fromRes, toRes] = await Promise.all([
      client.query(`select id, name from stores where lower(id) = $1 limit 1`, [
        transfer.from_store_id,
      ]),
      client.query(`select id, name from stores where lower(id) = $1 limit 1`, [
        transfer.to_store_id,
      ]),
    ]);
    const fromStore = fromRes.rows[0] ?? {
      id: transfer.from_store_id,
      name: transfer.from_store_id,
    };
    const toStore = toRes.rows[0] ?? {
      id: transfer.to_store_id,
      name: transfer.to_store_id,
    };

    const isFromVadodara =
      transfer.from_store_id.includes('vad') ||
      fromStore.name.toLowerCase().includes('vadodara');
    const isToVadodara =
      transfer.to_store_id.includes('vad') ||
      toStore.name.toLowerCase().includes('vadodara');
    const sameBranch = transfer.from_store_id === transfer.to_store_id;

    if (action === 'APPROVE') {
      if (transfer.status !== 'PENDING_APPROVAL') {
        throw new Error(`Challan is currently ${transfer.status} and cannot be approved.`);
      }

      const canApprove = isToVadodara
        ? caller.role === 'OWNER_ADMIN'
        : caller.role === 'STORE_MANAGER' && matchesStore(caller.storeId, transfer.to_store_id);

      if (!canApprove) {
        throw new Error(`Only ${toStore.name} can approve this challan.`);
      }

      await client.query(
        `update transfers
         set status = 'APPROVED_FOR_DISPATCH', approved_at = now()
         where id = $1`,
        [transfer.id]
      );

      await insertNotificationOnce(client, {
        title: `Step 2 — Approved! Ready to Dispatch Challan #${transfer.challan_no}`,
        message: `${toStore.name} approved Challan #${transfer.challan_no}. Click "Dispatch Parcel" to ship stock to ${toStore.name}.`,
        transferId: transfer.id,
        recipientRole: isFromVadodara ? 'OWNER_ADMIN' : 'STORE_MANAGER',
        recipientStoreId: isFromVadodara ? null : transfer.from_store_id,
        canApprove: true,
      });

      if (!sameBranch) {
        await insertNotificationOnce(client, {
          title: `You Approved Challan #${transfer.challan_no} (${fromStore.name} → ${toStore.name})`,
          message: `Challan #${transfer.challan_no} approved. Awaiting physical dispatch from ${fromStore.name}.`,
          transferId: transfer.id,
          recipientRole: isToVadodara ? 'OWNER_ADMIN' : 'STORE_MANAGER',
          recipientStoreId: isToVadodara ? null : transfer.to_store_id,
          canApprove: false,
        });
      }

      if (!isFromVadodara && !isToVadodara) {
        await insertNotificationOnce(client, {
          title: `Challan #${transfer.challan_no} Approved by ${toStore.name}`,
          message: `${toStore.name} approved Challan #${transfer.challan_no} from ${fromStore.name}. Ready for dispatch.`,
          transferId: transfer.id,
          recipientRole: 'OWNER_ADMIN',
          recipientStoreId: null,
          canApprove: false,
        });
      }
    }

    if (action === 'DISPATCH') {
      if (transfer.status !== 'APPROVED_FOR_DISPATCH') {
        throw new Error(`Challan must be approved by ${toStore.name} before dispatching.`);
      }

      const canDispatch = isFromVadodara
        ? caller.role === 'OWNER_ADMIN'
        : caller.role === 'STORE_MANAGER' && matchesStore(caller.storeId, transfer.from_store_id);

      if (!canDispatch) {
        throw new Error(`Only ${fromStore.name} can dispatch this challan.`);
      }

      const itemsRes = await client.query(
        `select variant_id, sent_qty from transfer_items where transfer_id = $1`,
        [transfer.id]
      );

      let totalPieces = 0;

      for (const item of itemsRes.rows) {
        const qty = Number(item.sent_qty) || 0;
        if (qty <= 0) continue;
        totalPieces += qty;

        await client.query(
          `update inventory
           set available_qty = greatest(0, available_qty - $1), updated_at = now()
           where lower(store_id) = $2 and variant_id = $3`,
          [qty, transfer.from_store_id, item.variant_id]
        );

        await client.query(
          `insert into inventory (store_id, variant_id, available_qty, in_transit_qty)
           values ($1, $2, 0, $3)
           on conflict (store_id, variant_id)
           do update set in_transit_qty = inventory.in_transit_qty + $3, updated_at = now()`,
          [transfer.to_store_id, item.variant_id, qty]
        );

        await client.query(
          `insert into stock_movements (movement_type, store_id, variant_id, delta_qty, reference_code, actor_role)
           values ('TRANSFER_OUT', $1, $2, $3, $4, $5)`,
          [
            transfer.from_store_id,
            item.variant_id,
            -qty,
            `CHALLAN #${transfer.challan_no}`,
            caller.role,
          ]
        );
      }

      await client.query(
        `update transfers
         set status = 'IN_TRANSIT', dispatched_at = now()
         where id = $1`,
        [transfer.id]
      );

      await insertNotificationOnce(client, {
        title: `Step 3 — Parcel Dispatched! Scan & Confirm Challan #${transfer.challan_no}`,
        message: `${fromStore.name} dispatched ${totalPieces} pcs to ${toStore.name}. Scan QR code or SKU / Product ID to confirm receipt.`,
        transferId: transfer.id,
        recipientRole: isToVadodara ? 'OWNER_ADMIN' : 'STORE_MANAGER',
        recipientStoreId: isToVadodara ? null : transfer.to_store_id,
        canApprove: true,
      });

      if (!sameBranch) {
        await insertNotificationOnce(client, {
          title: `Parcel Dispatched: Challan #${transfer.challan_no} (${fromStore.name} → ${toStore.name})`,
          message: `${totalPieces} pcs marked In Transit to ${toStore.name}. Awaiting QR scan confirmation at ${toStore.name}.`,
          transferId: transfer.id,
          recipientRole: isFromVadodara ? 'OWNER_ADMIN' : 'STORE_MANAGER',
          recipientStoreId: isFromVadodara ? null : transfer.from_store_id,
          canApprove: false,
        });
      }

      if (!isFromVadodara && !isToVadodara) {
        await insertNotificationOnce(client, {
          title: `Challan #${transfer.challan_no} Dispatched (${fromStore.name} → ${toStore.name})`,
          message: `${fromStore.name} dispatched ${totalPieces} pcs to ${toStore.name} (In Transit).`,
          transferId: transfer.id,
          recipientRole: 'OWNER_ADMIN',
          recipientStoreId: null,
          canApprove: false,
        });
      }
    }

    await client.query('COMMIT');
    return NextResponse.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update challan stage' },
      { status: 400 }
    );
  } finally {
    client.release();
  }
}