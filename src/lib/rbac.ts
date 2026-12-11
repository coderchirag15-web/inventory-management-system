import { Role } from './types';

export const ROLE_META: Record<
  Role,
  {
    label: string;
    subtitle: string;
    defaultHome: string;
    allowedPrefixes: string[];
  }
> = {
  OWNER_ADMIN: {
    label: 'Owner / HQ Admin',
    subtitle: 'All-India stock, bulk catalog import, transfers, audit & team permissions',
    defaultHome: '/',
    allowedPrefixes: [
      '/',
      '/catalog',
      '/catalog/import',
      '/labels',
      '/scan',
      '/transfers',
      '/sales',
      '/audit',
      '/notifications',
      '/team',
    ],
  },
  STORE_MANAGER: {
    label: 'Store Manager',
    subtitle: 'Branch transfers, inward challan verification, counter sales & QR labels',
    defaultHome: '/transfers',
    allowedPrefixes: [
      '/',
      '/catalog',
      '/labels',
      '/scan',
      '/transfers',
      '/sales',
      '/notifications',
    ],
  },
  STORE_STAFF: {
    label: 'Store Staff',
    subtitle: 'Floor QR SKU lookup, counter billing & customer returns',
    defaultHome: '/scan',
    allowedPrefixes: [
      '/scan',
      '/sales',
      '/catalog',
      '/notifications',
    ],
  },
};

export function canRoleAccessPath(role: Role, pathname: string): boolean {
  if (role === 'OWNER_ADMIN') return true;
  const allowed = ROLE_META[role]?.allowedPrefixes ?? [];
  return allowed.some((prefix) => {
    if (prefix === '/') return pathname === '/';
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
  });
}export type Role = 'OWNER_ADMIN' | 'STORE_MANAGER' | 'STORE_STAFF';
export type AccountStatus = 'PENDING' | 'APPROVED' | 'REJECTED';