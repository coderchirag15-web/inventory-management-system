'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createBrowserClient } from '@supabase/ssr';
import { CheckCircle2, Lock, Mail, MapPin, ScanLine, Store, User } from 'lucide-react';

type SignupRole = 'STORE_MANAGER' | 'STORE_STAFF';

const BRANCH_STORES = [
  { id: 'mumbai', label: 'Mumbai Studio', city: 'Mumbai' },
  { id: 'delhi', label: 'Delhi Studio', city: 'New Delhi' },
];

export default function StaffSignupPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [requestedRole, setRequestedRole] = useState<SignupRole>('STORE_STAFF');
  const [storeId, setStoreId] = useState<'mumbai' | 'delhi'>('mumbai');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const supabase = createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
      );

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            requested_role: requestedRole,
            store_id: storeId,
          },
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        setLoading(false);
        return;
      }

      const notifyRes = await fetch('/api/signup-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: signUpData?.user?.id,
          email: email.trim(),
          fullName: fullName.trim(),
          requestedRole,
          storeId,
        }),
      });

      if (!notifyRes.ok) {
        const raw = await notifyRes.text();
        const parsed = raw ? JSON.parse(raw) : {};
        setError(parsed?.error || 'Account created, but failed to notify Owner / HQ.');
        setLoading(false);
        return;
      }

      await supabase.auth.signOut();
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] px-4">
        <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-7 shadow-sm space-y-4 text-center">
          <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
          <h1 className="text-xl font-bold text-stone-900">Access Request Sent to Owner</h1>
          <p className="text-xs text-stone-600 leading-relaxed">
            Your registration as{' '}
            <strong className="text-stone-900">
              {requestedRole === 'STORE_MANAGER' ? 'Store Manager' : 'Store Staff'}
            </strong>{' '}
            for{' '}
            <strong className="text-stone-900">
              {BRANCH_STORES.find((s) => s.id === storeId)?.label}
            </strong>{' '}
            has been sent to the Owner / HQ Admin. You can sign in once approved.
          </p>
          <Link
            href="/login"
            className="inline-block w-full rounded-xl bg-[#1C1B1A] py-2.5 text-sm font-semibold text-[#FAF7F2] hover:bg-stone-800"
          >
            Back to Store Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] px-4 py-8">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-7 shadow-sm space-y-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#9A7838]">
            Amrin Khan • Team Onboarding
          </p>
          <h1 className="text-2xl font-bold text-stone-900 mt-1">Create Store Account</h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Select your branch and role. Owner / HQ receives an instant alert to approve your access.
          </p>
        </div>

        {/* Step 1: Select Store Location (Delhi / Mumbai only; Vadodara fixed for Owner) */}
        <div>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-stone-800 mb-2">
            <MapPin className="w-3.5 h-3.5 text-[#9A7838]" />
            <span>1. Select Store Location</span>
          </label>
          <div className="grid grid-cols-3 gap-2">
            {BRANCH_STORES.map((store) => (
              <button
                key={store.id}
                type="button"
                onClick={() => setStoreId(store.id as 'mumbai' | 'delhi')}
                className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
                  storeId === store.id
                    ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#FAF7F2]'
                    : 'border-stone-200 bg-[#FAF7F2] text-stone-700 hover:border-stone-300'
                }`}
              >
                <p className="text-[11px] font-semibold truncate">{store.label}</p>
                <p className="text-[10px] opacity-75">{store.city}</p>
              </button>
            ))}

            <div
              title="Vadodara Boutique is fixed exclusively for Owner / HQ Admin"
              className="rounded-xl border border-dashed border-stone-300 bg-stone-100 px-2.5 py-2 text-left opacity-70 cursor-not-allowed"
            >
              <p className="text-[11px] font-semibold text-stone-600 truncate">Vadodara HQ</p>
              <p className="text-[10px] text-[#9A7838] font-medium">Owner Only</p>
            </div>
          </div>
        </div>

        {/* Step 2: Select Role */}
        <div>
          <label className="block text-xs font-semibold text-stone-800 mb-2">
            2. Select Role
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setRequestedRole('STORE_MANAGER')}
              className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors ${
                requestedRole === 'STORE_MANAGER'
                  ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#FAF7F2]'
                  : 'border-stone-200 bg-[#FAF7F2] text-stone-700 hover:border-stone-300'
              }`}
            >
              <Store
                className={`w-4 h-4 ${
                  requestedRole === 'STORE_MANAGER' ? 'text-[#D4AF37]' : 'text-stone-500'
                }`}
              />
              <span className="text-xs font-semibold">Store Manager</span>
              <span className="text-[10px] opacity-80">Create & approve branch challans</span>
            </button>

            <button
              type="button"
              onClick={() => setRequestedRole('STORE_STAFF')}
              className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors ${
                requestedRole === 'STORE_STAFF'
                  ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#FAF7F2]'
                  : 'border-stone-200 bg-[#FAF7F2] text-stone-700 hover:border-stone-300'
              }`}
            >
              <ScanLine
                className={`w-4 h-4 ${
                  requestedRole === 'STORE_STAFF' ? 'text-[#D4AF37]' : 'text-stone-500'
                }`}
              />
              <span className="text-xs font-semibold">Store Staff</span>
              <span className="text-[10px] opacity-80">QR SKU lookup & counter sales</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSignup} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">Full Name</label>
            <div className="relative">
              <User className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Riya Sharma"
                className="w-full rounded-xl border border-stone-300 bg-slate-100/70 pl-9 pr-3 py-2 text-sm text-stone-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B69352]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">Work Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@amrinkhanpret.com"
                className="w-full rounded-xl border border-stone-300 bg-slate-100/70 pl-9 pr-3 py-2 text-sm text-stone-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B69352]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Password (min 8 characters)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-stone-300 bg-slate-100/70 pl-9 pr-3 py-2 text-sm text-stone-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B69352]"
              />
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#1C1B1A] py-2.5 text-sm font-semibold text-[#FAF7F2] hover:bg-stone-800 disabled:opacity-50"
          >
            {loading ? 'Submitting Request...' : 'Request Store Account'}
          </button>
        </form>

        <div className="pt-2 border-t border-stone-200 flex items-center justify-between text-xs text-stone-600">
          <Link href="/login" className="font-medium text-stone-900 hover:underline">
            Already approved? Store Sign In →
          </Link>
          <Link href="/owner/login" className="text-[#9A7838] font-medium hover:underline">
            Owner / HQ Portal
          </Link>
        </div>
      </div>
    </div>
  );
}