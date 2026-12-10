'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';
import { LogIn, LogOut, ShieldCheck } from 'lucide-react';

interface MeResponse {
  user: { id: string; email?: string } | null;
  profile: {
    fullName?: string;
    role: 'OWNER_ADMIN' | 'STORE_MANAGER' | 'STORE_STAFF';
    storeId?: string | null;
  } | null;
}

export function SidebarUserCard() {
  const router = useRouter();
  const [data, setData] = useState<MeResponse | null>(null);

  useEffect(() => {
    fetch('/api/me')
      .then((res) => res.json())
      .then((json: MeResponse) => setData(json))
      .catch(() => setData({ user: null, profile: null }));
  }, []);

  const handleSignOut = async () => {
    const supabase = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
    await supabase.auth.signOut();
    setData({ user: null, profile: null });
    router.push('/login');
    router.refresh();
  };

  if (!data?.user || !data.profile) {
    return (
      <div className="border-t border-stone-200 pt-3">
        <Link
          href="/login"
          className="flex items-center justify-center gap-2 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50"
        >
          <LogIn className="w-3.5 h-3.5 text-[#9A7838]" />
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="border-t border-stone-200 pt-3 space-y-2">
      <div className="rounded-lg bg-[#FAF7F2] border border-stone-200 p-2.5">
        <div className="flex items-center justify-between gap-1">
          <span className="text-xs font-semibold text-stone-900 truncate">
            {data.profile.fullName || data.user.email}
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
            <ShieldCheck className="w-3 h-3" />
            {data.profile.role}
          </span>
        </div>
        <p className="text-[11px] text-stone-500 truncate mt-0.5">{data.user.email}</p>
      </div>

      <button
        type="button"
        onClick={handleSignOut}
        className="flex items-center justify-center gap-1.5 w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
      >
        <LogOut className="w-3.5 h-3.5" />
        Sign Out
      </button>
    </div>
  );
}