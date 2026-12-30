import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';

const STORE_GROUPS: Record<string, string[]> = {
  'store-mum': ['store-mum', 'mumbai', 'mumbai studio'],
  mumbai: ['store-mum', 'mumbai', 'mumbai studio'],
  'mumbai studio': ['store-mum', 'mumbai', 'mumbai studio'],
  'store-del': ['store-del', 'delhi', 'delhi studio', 'new delhi'],
  delhi: ['store-del', 'delhi', 'delhi studio', 'new delhi'],
  'delhi studio': ['store-del', 'delhi', 'delhi studio', 'new delhi'],
  'new delhi': ['store-del', 'delhi', 'delhi studio', 'new delhi'],
  'store-vad': ['store-vad', 'vadodara', 'vadodara boutique'],
  vadodara: ['store-vad', 'vadodara', 'vadodara boutique'],
  'vadodara boutique': ['store-vad', 'vadodara', 'vadodara boutique'],
};

function normalizeRow(row: Record<string, unknown>) {
  return {
    id: String(row.id ?? ''),
    title: String(row.title ?? ''),
    message: String(row.message ?? ''),
    transferId: (row.transfer_id ?? row.transferId ?? null) as string | null,
    recipientRole: (row.recipient_role ?? row.recipientRole ?? 'STORE_MANAGER') as string,
    recipientStoreId: (row.recipient_store_id ??
      row.store_id ??
      row.recipientStoreId ??
      null) as string | null,
    canApprove: Boolean(row.can_approve ?? row.canApprove ?? false),
    isRead: Boolean(row.is_read ?? row.isRead ?? false),
    createdAt: String(row.created_at ?? row.createdAt ?? ''),
  };
}

function canonicalStoreScope(rawStoreId: string): string {
  const key = (rawStoreId || '').trim().toLowerCase();
  if (!key) return '';
  if (STORE_GROUPS['store-mum'].includes(key)) return 'store-mum';
  if (STORE_GROUPS['store-del'].includes(key)) return 'store-del';
  if (STORE_GROUPS['store-vad'].includes(key)) return 'store-vad';
  return key;
}

function buildViewerKey(req: NextRequest, role: string, rawStoreId: string): string {
  const headerUserId = (req.headers.get('x-user-id') || '').trim();
  const cookieUserId = (req.cookies.get('user_id')?.value || '').trim();
  const userId = headerUserId || cookieUserId;
  const storeScope = canonicalStoreScope(rawStoreId) || 'default';
  const roleScope = role || 'STORE_MANAGER';

  if (roleScope === 'OWNER_ADMIN') {
    return userId ? `user:${userId}:owner` : 'owner:global';
  }
  return userId ? `user:${userId}:store:${storeScope}` : `store:${storeScope}`;
}

async function expandStoreCandidates(
  client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<{ id: string }> }> },
  rawStoreId: string
): Promise<string[]> {
  const candidates = new Set<string>([
    rawStoreId,
    rawStoreId.toLowerCase(),
    ...(STORE_GROUPS[rawStoreId.toLowerCase()] ?? []),
  ]);

  try {
    const storeRows = await client.query(
      `select id::text as id
       from public.stores
       where lower(id::text) = any($1::text[])
          or lower(name) = any($1::text[])`,
      [Array.from(candidates)]
    );
    for (const r of storeRows.rows) candidates.add(r.id.toLowerCase());
  } catch {
    // Ignore if stores table differs
  }

  return Array.from(candidates).map((s) => s.toLowerCase());
}

async function hasNotificationReadsTable(
  client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<{ exists: boolean }> }> }
): Promise<boolean> {
  try {
    const res = await client.query<{ exists: boolean }>(`
      select exists (
        select 1
        from information_schema.tables
        where table_schema = 'public'
          and table_name = 'notification_reads'
      ) as exists
    `);
    return Boolean(res.rows[0]?.exists);
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  const rawStoreId = (req.nextUrl.searchParams.get('storeId') || '').trim();
  const role = (req.nextUrl.searchParams.get('role') || '').trim().toUpperCase();
  const viewerKey = buildViewerKey(req, role, rawStoreId);

  const client = await pool.connect();
  try {
    const colsRes = await client.query<{ column_name: string }>(
      `select column_name
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'notifications'`
    );
    const cols = new Set(colsRes.rows.map((r) => r.column_name));
    if (cols.size === 0) {
      return NextResponse.json({ notifications: [], unreadCount: 0, role: role || null });
    }

    const readsTableExists = await hasNotificationReadsTable(client);
    const where: string[] = [];
    const params: unknown[] = [];

    let readsJoin = '';
    let isReadSelect = cols.has('is_read') ? 'coalesce(n.is_read, false)' : 'false';

    if (readsTableExists && cols.has('id')) {
      params.push(viewerKey);
      const vIdx = params.length;
      readsJoin = `
        left join public.notification_reads nr
          on nr.notification_id = n.id::text
         and nr.viewer_key = $${vIdx}
      `;
      isReadSelect = `
        case
          when nr.notification_id is not null then true
          else ${cols.has('is_read') ? 'coalesce(n.is_read, false)' : 'false'}
        end
      `;
    }

    if (rawStoreId && role !== 'OWNER_ADMIN') {
      const candidates = await expandStoreCandidates(client, rawStoreId);
      params.push(candidates);
      const idx = params.length;

      const storeConds: string[] = [];
      if (cols.has('store_id')) {
        storeConds.push(`lower(n.store_id::text) = any($${idx}::text[])`);
      }
      if (cols.has('recipient_store_id')) {
        storeConds.push(`lower(n.recipient_store_id::text) = any($${idx}::text[])`);
      }
      if (storeConds.length > 0) {
        where.push(`(${storeConds.join(' or ')})`);
      }
    }

    const orderCol = cols.has('created_at')
      ? 'n.created_at desc nulls last'
      : cols.has('id')
      ? 'n.id desc'
      : '1';

    const sql = `
      select
        n.*,
        ${isReadSelect} as is_read
      from public.notifications n
      ${readsJoin}
      ${where.length ? `where ${where.join(' and ')}` : ''}
      order by ${orderCol}
      limit 100
    `;

    const res = await client.query<Record<string, unknown>>(sql, params);
    const normalized = res.rows.map(normalizeRow);

    const deduped = Array.from(
      new Map(
        normalized.map((row) => {
          const title = row.title.trim().toLowerCase();
          const msg = row.message.trim().toLowerCase();
          const store = String(row.recipientStoreId ?? '').trim().toLowerCase();
          const key = role === 'OWNER_ADMIN' ? `${title}|${msg}` : `${store}|${title}|${msg}`;
          return [key, row];
        })
      ).values()
    );

    const unreadCount = deduped.filter((n) => !n.isRead).length;

    return NextResponse.json({
      notifications: deduped,
      unreadCount,
      role: role || null,
    });
  } catch (err) {
    console.error('GET /api/notifications error:', err);
    const message = err instanceof Error ? err.message : 'Failed to load notifications.';
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}

export async function PATCH(req: NextRequest) {
  const rawStoreId = (req.nextUrl.searchParams.get('storeId') || '').trim();
  const role = (req.nextUrl.searchParams.get('role') || '').trim().toUpperCase();
  const viewerKey = buildViewerKey(req, role, rawStoreId);
  const storeScope = canonicalStoreScope(rawStoreId);

  let idsFilter: string[] | null = null;
  try {
    const body = (await req.json()) as { notificationIds?: unknown };
    if (Array.isArray(body?.notificationIds)) {
      const cleaned = body.notificationIds.map((v) => String(v).trim()).filter(Boolean);
      if (cleaned.length > 0) idsFilter = cleaned;
    }
  } catch {
    // Optional body
  }

  const client = await pool.connect();
  try {
    const colsRes = await client.query<{ column_name: string }>(
      `select column_name
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'notifications'`
    );
    const cols = new Set(colsRes.rows.map((r) => r.column_name));
    const readsTableExists = await hasNotificationReadsTable(client);

    if (readsTableExists && cols.has('id')) {
      const params: unknown[] = [viewerKey, storeScope];
      const filters: string[] = [];

      if (idsFilter) {
        params.push(idsFilter);
        filters.push(`n.id::text = any($${params.length}::text[])`);
      }

      if (rawStoreId && role !== 'OWNER_ADMIN') {
        const candidates = await expandStoreCandidates(client, rawStoreId);
        params.push(candidates);
        const sIdx = params.length;
        const storeConds: string[] = [];
        if (cols.has('store_id')) {
          storeConds.push(`lower(n.store_id::text) = any($${sIdx}::text[])`);
        }
        if (cols.has('recipient_store_id')) {
          storeConds.push(`lower(n.recipient_store_id::text) = any($${sIdx}::text[])`);
        }
        if (storeConds.length > 0) {
          filters.push(`(${storeConds.join(' or ')})`);
        }
      }

      await client.query(
        `insert into public.notification_reads (notification_id, viewer_key, store_id)
         select n.id::text, $1, $2
         from public.notifications n
         ${filters.length ? `where ${filters.join(' and ')}` : ''}
         on conflict (notification_id, viewer_key) do nothing`,
        params
      );

      return NextResponse.json({ ok: true, unreadCount: 0 });
    }

    if (cols.has('is_read') && rawStoreId && role !== 'OWNER_ADMIN') {
      const candidates = await expandStoreCandidates(client, rawStoreId);
      const conds: string[] = [];
      if (cols.has('store_id')) conds.push('lower(store_id::text) = any($1::text[])');
      if (cols.has('recipient_store_id')) {
        conds.push('lower(recipient_store_id::text) = any($1::text[])');
      }
      if (conds.length > 0) {
        await client.query(
          `update public.notifications set is_read = true where ${conds.join(' or ')}`,
          [candidates]
        );
      }
    }

    return NextResponse.json({ ok: true, unreadCount: 0 });
  } catch (err) {
    console.error('PATCH /api/notifications error:', err);
    const message = err instanceof Error ? err.message : 'Failed to mark notifications read.';
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}