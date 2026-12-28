import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { pool } from '@/lib/db';

export async function GET() {
  try {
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
      return NextResponse.json({ user: null, profile: null }, { status: 401 });
    }

    let profile = null;
    try {
      const res = await pool.query(
        `select id, email, full_name as "fullName", role, store_id as "storeId",
                status, requested_role as "requestedRole"
         from profiles
         where id = $1
         limit 1`,
        [user.id]
      );
      profile = res.rows[0] ?? null;
    } catch (dbErr) {
      console.error('[/api/me] DB query error:', dbErr);
    }

    if (!profile) {
      const metaRole =
        (user.app_metadata?.role as string | undefined) ??
        (user.user_metadata?.role as string | undefined) ??
        'STORE_STAFF';

      profile = {
        id: user.id,
        email: user.email,
        fullName: user.user_metadata?.full_name ?? user.email?.split('@')[0] ?? 'User',
        role: metaRole.trim().toUpperCase(),
        storeId: (user.user_metadata?.store_id as string | undefined) ?? null,
        status: String(user.user_metadata?.status ?? 'APPROVED').trim().toUpperCase(),
        requestedRole: metaRole.trim().toUpperCase(),
      };
    }

    return NextResponse.json({
      user: { id: user.id, email: user.email },
      profile,
    });
  } catch (err) {
    console.error('[/api/me] Unexpected error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}