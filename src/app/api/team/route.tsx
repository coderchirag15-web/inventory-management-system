import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { pool } from '@/lib/db';

async function getCallerRole() {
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

  const res = await pool.query(`select role from profiles where id = $1 limit 1`, [user.id]);
  return res.rows[0]?.role ?? 'STORE_STAFF';
}

export async function GET() {
  const role = await getCallerRole();
  if (role !== 'OWNER_ADMIN') {
    return NextResponse.json({ error: 'OWNER_ADMIN access required' }, { status: 403 });
  }

  const res = await pool.query(
    `select p.id, p.email, p.full_name as "fullName", p.role, p.store_id as "storeId",
            s.name as "storeName"
     from profiles p
     left join stores s on s.id = p.store_id
     order by p.created_at asc`
  );

  return NextResponse.json({ members: res.rows });
}

export async function PATCH(request: Request) {
  const callerRole = await getCallerRole();
  if (callerRole !== 'OWNER_ADMIN') {
    return NextResponse.json({ error: 'OWNER_ADMIN access required' }, { status: 403 });
  }

  const body = await request.json();
  const { id, role, storeId, fullName } = body as {
    id?: string;
    role?: 'OWNER_ADMIN' | 'STORE_MANAGER' | 'STORE_STAFF';
    storeId?: string | null;
    fullName?: string;
  };

  if (!id || !role || !['OWNER_ADMIN', 'STORE_MANAGER', 'STORE_STAFF'].includes(role)) {
    return NextResponse.json({ error: 'Valid profile id and role are required' }, { status: 400 });
  }

  const normalizedStore = storeId && storeId.trim() !== '' ? storeId.trim() : null;

  await pool.query(
    `update profiles
     set role = $1,
         store_id = $2,
         full_name = coalesce(nullif($3, ''), full_name)
     where id = $4`,
    [role, normalizedStore, fullName?.trim() ?? '', id]
  );

  return NextResponse.json({ ok: true });
}