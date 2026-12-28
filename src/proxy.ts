import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { canRoleAccessPath, ROLE_META } from '@/lib/rbac';
import { Role } from '@/lib/types';

const PUBLIC_PATHS = ['/login', '/signup', '/owner/login', '/api/health'];
const FAST_API_PATHS = ['/api/me', '/api/notifications', '/api/bootstrap'];

type CachedProfile = {
  role: string;
  status: string;
  source: string;
  expiresAt: number;
};

const PROFILE_CACHE_TTL_MS = 30_000;
const profileCache = new Map<string, CachedProfile>();

function normalizePath(pathname: string): string {
  if (!pathname) return '/';
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

function isPublicPath(pathname: string): boolean {
  const cleanPath = normalizePath(pathname);
  if (
    cleanPath.startsWith('/_next') ||
    cleanPath.startsWith('/favicon') ||
    cleanPath.match(/\.(svg|png|jpg|jpeg|gif|webp|ico)$/)
  ) {
    return true;
  }
  return PUBLIC_PATHS.some(
    (publicPath) => cleanPath === publicPath || cleanPath.startsWith(`${publicPath}/`)
  );
}

function redirectWithCookies(
  request: NextRequest,
  targetPathname: string,
  cookiesToCopy: NextResponse,
  decision: string,
  profileSource: string,
  profileErrMsg = '',
  nextParam?: string
): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = targetPathname;
  url.search = '';
  if (nextParam) {
    url.searchParams.set('next', nextParam);
  }

  const redirectResponse = NextResponse.redirect(url);
  for (const cookie of cookiesToCopy.cookies.getAll()) {
    redirectResponse.cookies.set(cookie);
  }
  redirectResponse.headers.set('x-proxy-decision', decision);
  redirectResponse.headers.set('x-proxy-profile', profileSource);
  if (profileErrMsg) {
    redirectResponse.headers.set('x-proxy-profile-err', profileErrMsg.slice(0, 120));
  }
  return redirectResponse;
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey || !url.startsWith('http')) {
    response.headers.set('x-proxy-decision', 'no-supabase-env');
    return response;
  }

  const pathname = normalizePath(request.nextUrl.pathname);

  if (isPublicPath(pathname) || FAST_API_PATHS.includes(pathname)) {
    response.headers.set('x-proxy-decision', 'fast-bypass');
    return response;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    return redirectWithCookies(request, '/login', response, 'unauthenticated', 'none', '', pathname);
  }

  if (!pathname.startsWith('/api/')) {
    const now = Date.now();
    const cached = profileCache.get(user.id);

    let roleRaw: string | undefined = cached?.role;
    let statusRaw: string | undefined = cached?.status;
    let profileSource = cached?.source ?? 'cache';
    let profileErrMsg = '';

    if (!cached || cached.expiresAt <= now) {
      const serviceRoleKey =
        process.env.SUPABASE_SERVICE_ROLE_KEY ??
        process.env.SUPABASE_SERVICE_KEY;

      const reader = serviceRoleKey
        ? createClient(url, serviceRoleKey, {
            auth: { persistSession: false, autoRefreshToken: false },
          })
        : supabase;

      const { data: profile, error: profileError } = await reader
        .from('profiles')
        .select('role, status')
        .eq('id', user.id)
        .maybeSingle();

      if (profileError) {
        profileSource = 'err';
        profileErrMsg = profileError.code || profileError.message || 'query-error';
      } else if (profile?.role) {
        profileSource = serviceRoleKey ? 'service-db' : 'ssr-db';
      } else {
        profileSource = 'meta-fallback';
      }

      roleRaw =
        (profile?.role as string | undefined) ??
        (user.app_metadata?.role as string | undefined) ??
        (user.user_metadata?.role as string | undefined) ??
        'STORE_STAFF';

      statusRaw = String(
        profile?.status ??
          (user.user_metadata?.status as string | undefined) ??
          'APPROVED'
      );

      if (!profileError && profile?.role) {
        profileCache.set(user.id, {
          role: roleRaw,
          status: statusRaw,
          source: profileSource,
          expiresAt: now + PROFILE_CACHE_TTL_MS,
        });
      }
    }

    const normalizedRole = String(roleRaw ?? 'STORE_STAFF').trim().toUpperCase();
    const role = normalizedRole as Role;
    const status = String(statusRaw ?? 'APPROVED').trim().toUpperCase();

    if (normalizedRole !== 'OWNER_ADMIN' && status !== 'APPROVED') {
      return redirectWithCookies(request, '/login', response, 'not-approved', profileSource, profileErrMsg);
    }

    const isDashboardPath = pathname === '/';
    const isLabelsPath = pathname === '/labels' || pathname.startsWith('/labels/');
    const isTransfersPath = pathname === '/transfers' || pathname.startsWith('/transfers/');
    const isManagerOrOwnerRoute = isDashboardPath || isLabelsPath || isTransfersPath;

    if (
      isManagerOrOwnerRoute &&
      (normalizedRole === 'STORE_MANAGER' || normalizedRole === 'OWNER_ADMIN')
    ) {
      response.headers.set('x-proxy-decision', 'allow-role-route');
      response.headers.set('x-proxy-profile', profileSource);
      return response;
    }

    if (isManagerOrOwnerRoute && profileSource === 'err') {
      const metaRole = String(
        user.app_metadata?.role ?? user.user_metadata?.role ?? ''
      )
        .trim()
        .toUpperCase();
      if (metaRole === 'STORE_MANAGER' || metaRole === 'OWNER_ADMIN' || metaRole === '') {
        response.headers.set('x-proxy-decision', 'allow-err-fallback');
        response.headers.set('x-proxy-profile', profileSource);
        if (profileErrMsg) {
          response.headers.set('x-proxy-profile-err', profileErrMsg.slice(0, 120));
        }
        return response;
      }
    }

    if (!canRoleAccessPath(role, pathname)) {
      const fallbackHome =
        role === 'STORE_MANAGER' || role === 'OWNER_ADMIN'
          ? '/'
          : ROLE_META[role]?.defaultHome ?? '/scan';
      return redirectWithCookies(
        request,
        fallbackHome,
        response,
        `denied:${normalizedRole}:${pathname}`,
        profileSource,
        profileErrMsg
      );
    }

    response.headers.set('x-proxy-profile', profileSource);
  }

  response.headers.set('x-proxy-decision', 'allow');
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};