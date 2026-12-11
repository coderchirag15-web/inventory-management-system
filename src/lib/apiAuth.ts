import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { pool } from '@/lib/db';

export async function requireRole(allowedRoles: string[]) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Allow local demo mode only when Supabase env keys are not configured yet
  if (!url || !anonKey) {
    return { ok: true as const, userId: 'demo-user', role: allowedRoles[0] ?? 'OWNER_ADMIN' };
  }

  const cookieStore = await cookies();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll() {
        // Refreshed cookies are written by middleware
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }),
    };
  }

  const prof = await pool.query(`select role from profiles where id = $1`, [user.id]);
  const role: string = prof.rows[0]?.role ?? 'STORE_STAFF';

  if (!allowedRoles.includes(role)) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'Forbidden for your role.' }, { status: 403 }),
    };
  }

  return { ok: true as const, userId: user.id, role };
}