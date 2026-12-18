import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { pool } from "@/lib/db";

function getBranchKey(storeId: string | null): string {
  const clean = (storeId ?? "").trim().toLowerCase();
  if (!clean) return "";
  if (clean.includes("mum")) return "mum";
  if (clean.includes("del")) return "del";
  if (clean.includes("vad")) return "vad";
  return clean;
}

export async function GET() {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) {
      return NextResponse.json({ notifications: [] });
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
      return NextResponse.json({ notifications: [] }, { status: 401 });
    }

    const profileRes = await pool.query(
      `select role, lower(trim(store_id)) as "storeId" from profiles where id = $1 limit 1`,
      [user.id]
    );
    const role = profileRes.rows[0]?.role ?? "STORE_STAFF";
    const storeId = profileRes.rows[0]?.storeId ?? null;

    if (role === "OWNER_ADMIN") {
      const res = await pool.query(
        `select id, title, message, transfer_id as "transferId",
                recipient_role as "recipientRole", recipient_store_id as "recipientStoreId",
                can_approve as "canApprove", is_read as "isRead", created_at as "createdAt"
         from notifications
         where recipient_role = 'OWNER_ADMIN'
         order by created_at desc
         limit 50`
      );
      return NextResponse.json({ notifications: res.rows, role, storeId });
    }

    const branchKey = getBranchKey(storeId);
    const res = await pool.query(
      `select id, title, message, transfer_id as "transferId",
              recipient_role as "recipientRole", recipient_store_id as "recipientStoreId",
              can_approve as "canApprove", is_read as "isRead", created_at as "createdAt"
       from notifications
       where recipient_role = $1
         and (
           lower(trim(coalesce(recipient_store_id, ''))) = $2
           or ($3 <> '' and lower(coalesce(recipient_store_id, '')) like '%' || $3 || '%')
         )
       order by created_at desc
       limit 50`,
      [role, storeId ?? "", branchKey]
    );

    return NextResponse.json({ notifications: res.rows, role, storeId });
  } catch (err) {
    console.error("[/api/notifications] GET error:", err);
    return NextResponse.json({ notifications: [] }, { status: 500 });
  }
}

export async function PATCH() {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) return NextResponse.json({ ok: true });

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
    if (!user)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const profileRes = await pool.query(
      `select role, lower(trim(store_id)) as "storeId" from profiles where id = $1 limit 1`,
      [user.id]
    );
    const role = profileRes.rows[0]?.role ?? "STORE_STAFF";
    const storeId = profileRes.rows[0]?.storeId ?? null;

    if (role === "OWNER_ADMIN") {
      await pool.query(
        `update notifications set is_read = true where recipient_role = 'OWNER_ADMIN'`
      );
    } else {
      const branchKey = getBranchKey(storeId);
      await pool.query(
        `update notifications
         set is_read = true
         where recipient_role = $1
           and (
             lower(trim(coalesce(recipient_store_id, ''))) = $2
             or ($3 <> '' and lower(coalesce(recipient_store_id, '')) like '%' || $3 || '%')
           )`,
        [role, storeId ?? "", branchKey]
      );
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}