import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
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

  const res = await pool.query(`select id, role from profiles where id = $1 limit 1`, [user.id]);
  return { id: user.id, role: res.rows[0]?.role ?? 'STORE_STAFF' };
}

export async function GET() {
  const caller = await getCaller();
  if (!caller || caller.role !== 'OWNER_ADMIN') {
    return NextResponse.json({ error: 'OWNER_ADMIN access required' }, { status: 403 });
  }

  // Sync any auth.users accounts missing from public.profiles as PENDING
  const syncedUsers = await pool.query(`
    insert into public.profiles (id, email, full_name, role, requested_role, store_id, status)
    select
      u.id,
      u.email,
      coalesce(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)),
      case when u.raw_user_meta_data->>'requested_role' = 'STORE_MANAGER' then 'STORE_MANAGER' else 'STORE_STAFF' end,
      case when u.raw_user_meta_data->>'requested_role' = 'STORE_MANAGER' then 'STORE_MANAGER' else 'STORE_STAFF' end,
      case when u.raw_user_meta_data->>'store_id' in ('delhi', 'mumbai') then u.raw_user_meta_data->>'store_id' else 'mumbai' end,
      'PENDING'
    from auth.users u
    where not exists (select 1 from public.profiles p where p.id = u.id)
    returning email, full_name, requested_role, store_id
  `);

  for (const row of syncedUsers.rows) {
    const branchLabel = row.store_id === 'delhi' ? 'Delhi Studio' : 'Mumbai Studio';
    const roleLabel = row.requested_role === 'STORE_MANAGER' ? 'Store Manager' : 'Store Staff';
    const displayName = row.full_name || row.email;

    await pool.query(
      `insert into public.notifications
         (title, message, recipient_role, recipient_store_id, can_approve, is_read)
       values ($1, $2, 'OWNER_ADMIN', null, false, false)`,
      [
        `New Portal Access Request: ${displayName}`,
        `${displayName} (${row.email}) requested ${roleLabel} access for ${branchLabel}. Review in Team & Store Roles.`,
      ]
    );
  }

  const res = await pool.query(
    `select p.id, p.email, p.full_name as "fullName", p.role,
            p.requested_role as "requestedRole", p.status,
            p.store_id as "storeId", s.name as "storeName"
     from profiles p
     left join stores s on s.id = p.store_id
     order by case when p.status = 'PENDING' then 0 else 1 end, p.created_at desc nulls last`
  );

  return NextResponse.json({ members: res.rows });
}

export async function PATCH(request: Request) {
  const caller = await getCaller();
  if (!caller || caller.role !== 'OWNER_ADMIN') {
    return NextResponse.json({ error: 'OWNER_ADMIN access required' }, { status: 403 });
  }

  const body = await request.json();
  const { id, role, storeId, status } = body as {
    id?: string;
    role?: 'OWNER_ADMIN' | 'STORE_MANAGER' | 'STORE_STAFF';
    storeId?: string | null;
    status?: 'PENDING' | 'APPROVED' | 'REJECTED';
  };

  if (!id || !role || !['OWNER_ADMIN', 'STORE_MANAGER', 'STORE_STAFF'].includes(role)) {
    return NextResponse.json({ error: 'Valid profile id and role are required' }, { status: 400 });
  }

  let normalizedStore = storeId && storeId.trim() !== '' ? storeId.trim() : null;

  // Enforce: Vadodara Boutique is fixed exclusively for OWNER_ADMIN
  if (role === 'OWNER_ADMIN') {
    normalizedStore = 'vadodara';
  } else if (normalizedStore === 'vadodara') {
    return NextResponse.json(
      { error: 'Vadodara Boutique is fixed exclusively for Owner / HQ Admin. Choose Mumbai Studio or Delhi Studio.' },
      { status: 400 }
    );
  }

  const normalizedStatus =
    status && ['PENDING', 'APPROVED', 'REJECTED'].includes(status) ? status : 'APPROVED';

  await pool.query(
    `update public.profiles
     set role = $1,
         store_id = $2,
         status = $3
     where id = $4`,
    [role, normalizedStore, normalizedStatus, id]
  );

  // Auto-confirm Supabase Auth email and sync metadata on approval so login works immediately
  if (normalizedStatus === 'APPROVED') {
    await pool.query(
      `update auth.users
       set email_confirmed_at = coalesce(email_confirmed_at, now()),
           raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) ||
             jsonb_build_object('role', $1::text, 'status', 'APPROVED', 'store_id', $2::text)
       where id = $3`,
      [role, normalizedStore, id]
    );
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const caller = await getCaller();
  if (!caller || caller.role !== 'OWNER_ADMIN') {
    return NextResponse.json({ error: 'OWNER_ADMIN access required' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
  }

  if (id === caller.id) {
    return NextResponse.json({ error: 'You cannot delete your own Owner account.' }, { status: 400 });
  }

  // Delete profile row
  await pool.query(`delete from profiles where id = $1`, [id]);

  // Also delete from Supabase Auth if service role key is configured
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceRoleKey) {
    const adminSupabase = createClient(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    await adminSupabase.auth.admin.deleteUser(id).catch(() => {});
  }

  return NextResponse.json({ ok: true });
}