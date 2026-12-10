import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { pool } from '@/lib/db';

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return NextResponse.json({ user: null, profile: null }, { status: 200 });
  }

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

  if (!user) {
    return NextResponse.json({ user: null, profile: null }, { status: 200 });
  }

  const res = await pool.query(
    `select id, email, full_name as "fullName", role, store_id as "storeId"
     from profiles where id = $1 limit 1`,
    [user.id]
  );

  const profile = res.rows[0] ?? {
    id: user.id,
    email: user.email,
    fullName: user.user_metadata?.full_name ?? user.email?.split('@')[0] ?? 'Staff',
    role: 'STORE_STAFF',
    storeId: null,
  };

  return NextResponse.json({
    user: { id: user.id, email: user.email },
    profile,
  });
}