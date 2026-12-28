import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { userId, email, fullName, requestedRole, storeId } = body as {
      userId?: string;
      email?: string;
      fullName?: string;
      requestedRole?: 'STORE_MANAGER' | 'STORE_STAFF';
      storeId?: string;
    };

    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail) {
      return NextResponse.json({ error: 'Email is required.' }, { status: 400 });
    }

    const validRole =
      requestedRole === 'STORE_MANAGER' ? 'STORE_MANAGER' : 'STORE_STAFF';
    const validStore =
      storeId === 'delhi' || storeId === 'mumbai' ? storeId : 'mumbai';
    const cleanName = (fullName || '').trim() || cleanEmail.split('@')[0];

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Find auth.users id if userId wasn't returned (e.g. when email confirmation is enabled)
      let resolvedId = userId || null;
      if (!resolvedId) {
        const userLookup = await client.query(
          `select id from auth.users where lower(email) = $1 limit 1`,
          [cleanEmail]
        );
        resolvedId = userLookup.rows[0]?.id ?? null;
      }

      if (resolvedId) {
        await client.query(
          `insert into public.profiles (id, email, full_name, role, requested_role, store_id, status)
           values ($1, $2, $3, $4, $4, $5, 'PENDING')
           on conflict (id) do update
           set email = excluded.email,
               full_name = excluded.full_name,
               role = excluded.role,
               requested_role = excluded.requested_role,
               store_id = excluded.store_id,
               status = 'PENDING'`,
          [resolvedId, cleanEmail, cleanName, validRole, validStore]
        );
      }

      const branchLabel =
        validStore === 'delhi' ? 'Delhi Studio' : 'Mumbai Studio';
      const roleLabel =
        validRole === 'STORE_MANAGER' ? 'Store Manager' : 'Store Staff';

      await client.query(
        `insert into public.notifications
           (title, message, recipient_role, recipient_store_id, can_approve, is_read)
         values ($1, $2, 'OWNER_ADMIN', null, false, false)`,
        [
          `New Portal Access Request: ${cleanName}`,
          `${cleanName} (${cleanEmail}) requested ${roleLabel} access for ${branchLabel}. Approve or reject in Team & Store Roles.`,
        ]
      );

      await client.query('COMMIT');
      return NextResponse.json({ ok: true });
    } catch (dbErr) {
      await client.query('ROLLBACK');
      console.error('[/api/signup-request] DB error:', dbErr);
      return NextResponse.json(
        { error: dbErr instanceof Error ? dbErr.message : 'Database error' },
        { status: 500 }
      );
    } finally {
      client.release();
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid request' },
      { status: 400 }
    );
  }
}