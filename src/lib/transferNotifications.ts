import type { PoolClient } from 'pg';

export type TransferNotificationEvent =
  | 'CREATED'
  | 'APPROVED'
  | 'REJECTED'
  | 'DISPATCHED'
  | 'RECEIVED';

interface EmitTransferNotificationInput {
  event: TransferNotificationEvent;
  transferId: string;
  challanNo: string;
  fromStoreId: string;
  toStoreId: string;
  actorStoreId?: string;
  itemSummary?: string;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STORE_CANON: Record<string, { slug: string; label: string }> = {
  'store-mum': { slug: 'store-mum', label: 'Mumbai Studio' },
  mumbai: { slug: 'store-mum', label: 'Mumbai Studio' },
  'mumbai studio': { slug: 'store-mum', label: 'Mumbai Studio' },
  'store-del': { slug: 'store-del', label: 'Delhi Studio' },
  delhi: { slug: 'store-del', label: 'Delhi Studio' },
  'delhi studio': { slug: 'store-del', label: 'Delhi Studio' },
  'new delhi': { slug: 'store-del', label: 'Delhi Studio' },
  'store-vad': { slug: 'store-vad', label: 'Vadodara Boutique' },
  vadodara: { slug: 'store-vad', label: 'Vadodara Boutique' },
  'vadodara boutique': { slug: 'store-vad', label: 'Vadodara Boutique' },
};

function labelStore(id: string): string {
  const key = (id || '').trim().toLowerCase();
  return STORE_CANON[key]?.label ?? id;
}

async function resolveCanonicalStoreId(
  client: PoolClient,
  rawStoreId: string
): Promise<string> {
  const clean = (rawStoreId || '').trim();
  if (!clean) return '';

  const lower = clean.toLowerCase();
  const candidates = Array.from(
    new Set([clean, lower, STORE_CANON[lower]?.slug].filter(Boolean) as string[])
  );

  await client.query('savepoint sp_canon_store');
  try {
    const res = await client.query<{ id: string }>(
      `select id::text as id
       from stores
       where lower(id::text) = any($1::text[])
          or lower(name) = any($1::text[])
       limit 1`,
      [candidates.map((c) => c.toLowerCase())]
    );
    await client.query('release savepoint sp_canon_store');
    if (res.rows[0]?.id) return res.rows[0].id;
  } catch {
    await client.query('rollback to savepoint sp_canon_store');
  }

  return STORE_CANON[lower]?.slug ?? clean;
}

function buildCopy(input: EmitTransferNotificationInput) {
  const fromName = labelStore(input.fromStoreId);
  const toName = labelStore(input.toStoreId);
  const actorName = labelStore(input.actorStoreId || input.fromStoreId);
  const itemPart = input.itemSummary ? `${input.itemSummary}: ` : '';

  switch (input.event) {
    case 'CREATED':
      return {
        title: `Challan Created ${input.challanNo}`,
        message: `${itemPart}Challan ${input.challanNo} created at ${fromName} (${fromName} to ${toName}).`,
        actorStoreId: input.fromStoreId,
      };
    case 'APPROVED':
      return {
        title: `Challan Approved ${input.challanNo}`,
        message: `${itemPart}Challan ${input.challanNo} approved at ${toName} (${fromName} to ${toName}).`,
        actorStoreId: input.toStoreId,
      };
    case 'REJECTED':
      return {
        title: `Challan Rejected ${input.challanNo}`,
        message: `${itemPart}Challan ${input.challanNo} rejected at ${actorName || toName} (${fromName} to ${toName}).`,
        actorStoreId: input.actorStoreId || input.toStoreId,
      };
    case 'DISPATCHED':
      return {
        title: `Challan Dispatched ${input.challanNo}`,
        message: `${itemPart}Challan ${input.challanNo} dispatched from ${fromName} to ${toName}.`,
        actorStoreId: input.fromStoreId,
      };
    case 'RECEIVED':
      return {
        title: `Challan Received ${input.challanNo}`,
        message: `${itemPart}Challan ${input.challanNo} confirmed received at ${actorName || toName} (${fromName} to ${toName}).`,
        actorStoreId: input.toStoreId,
      };
  }
}

export async function emitDualStoreTransferNotifications(
  client: PoolClient,
  input: EmitTransferNotificationInput
): Promise<void> {
  const copy = buildCopy(input);

  const fromStoreKey = await resolveCanonicalStoreId(client, input.fromStoreId);
  const toStoreKey = await resolveCanonicalStoreId(client, input.toStoreId);

  const uniqueStores = Array.from(
    new Set([fromStoreKey, toStoreKey].map((s) => s.toLowerCase()).filter(Boolean))
  ).map((lower) => (lower === fromStoreKey.toLowerCase() ? fromStoreKey : toStoreKey));

  const recipients = uniqueStores.map((storeId) => ({
    storeId,
    role: 'STORE_MANAGER',
    canApprove:
      input.event === 'CREATED' &&
      storeId.toLowerCase() === toStoreKey.toLowerCase(),
  }));

  await client.query('savepoint sp_transfer_notif');
  try {
    const colsRes = await client.query<{ column_name: string; data_type: string }>(
      `select column_name, data_type
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'notifications'`
    );
    if (colsRes.rows.length === 0) {
      await client.query('release savepoint sp_transfer_notif');
      return;
    }

    const colTypes = new Map(colsRes.rows.map((r) => [r.column_name, r.data_type]));
    const tidType = colTypes.get('transfer_id');
    const canInsertTransferId =
      Boolean(tidType) && (tidType !== 'uuid' || UUID_RE.test(input.transferId));
    const eventTypeVal = `TRANSFER_${input.event}`;

    const storeFilterCol = colTypes.has('recipient_store_id')
      ? 'recipient_store_id'
      : colTypes.has('store_id')
      ? 'store_id'
      : null;

    for (const target of recipients) {
      if (colTypes.has('title') && colTypes.has('message') && storeFilterCol) {
        const dup = await client.query(
          `select 1
           from notifications
           where title = $1
             and message = $2
             and ${storeFilterCol}::text = $3
             ${colTypes.has('created_at') ? `and created_at > now() - interval '30 seconds'` : ''}
           limit 1`,
          [copy.title, copy.message, target.storeId]
        );
        if ((dup.rowCount ?? 0) > 0) continue;
      }

      const insertCols: string[] = [];
      const placeholders: string[] = [];
      const values: unknown[] = [];

      const pushCol = (col: string, val: unknown, castUuid = false) => {
        insertCols.push(col);
        values.push(val);
        placeholders.push(castUuid ? `$${values.length}::uuid` : `$${values.length}`);
      };

      if (colTypes.has('title')) pushCol('title', copy.title);
      if (colTypes.has('message')) pushCol('message', copy.message);
      if (colTypes.has('store_id')) {
        pushCol('store_id', target.storeId, colTypes.get('store_id') === 'uuid');
      }
      if (colTypes.has('recipient_store_id')) {
        pushCol(
          'recipient_store_id',
          target.storeId,
          colTypes.get('recipient_store_id') === 'uuid'
        );
      }
      if (colTypes.has('actor_store_id')) pushCol('actor_store_id', copy.actorStoreId);
      if (colTypes.has('recipient_role')) pushCol('recipient_role', target.role);
      if (colTypes.has('challan_no')) pushCol('challan_no', input.challanNo);
      if (colTypes.has('event_type')) pushCol('event_type', eventTypeVal);
      if (colTypes.has('is_read')) pushCol('is_read', false);
      if (colTypes.has('can_approve')) pushCol('can_approve', target.canApprove);
      if (canInsertTransferId) {
        pushCol('transfer_id', input.transferId, tidType === 'uuid');
      }

      if (insertCols.length > 0) {
        await client.query(
          `insert into notifications (${insertCols.join(', ')}) values (${placeholders.join(', ')})`,
          values
        );
      }
    }

    await client.query('release savepoint sp_transfer_notif');
  } catch (err) {
    console.error('[emitDualStoreTransferNotifications] error:', err);
    await client.query('rollback to savepoint sp_transfer_notif');
  }
}