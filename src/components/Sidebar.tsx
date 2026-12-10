"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  Bell,
  ClipboardList,
  FileSpreadsheet,
  LayoutDashboard,
  QrCode,
  ScanLine,
  Shirt,
  ShoppingBag,
} from "lucide-react";
import { SidebarUserCard } from "./SidebarUserCard";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/catalog", label: "Catalog & Stock", icon: Shirt },
  { href: "/catalog/import", label: "CSV Import", icon: FileSpreadsheet },
  { href: "/labels", label: "QR Labels", icon: QrCode },
  { href: "/scan", label: "Scan SKU", icon: ScanLine },
  { href: "/transfers", label: "Inter-Store Transfers", icon: ArrowLeftRight },
  { href: "/sales", label: "Counter Sales & Returns", icon: ShoppingBag },
  { href: "/audit", label: "Stock Audit Log", icon: ClipboardList },
  { href: "/notifications", label: "Alerts & Notifications", icon: Bell },
];

export function Sidebar() {
  const pathname = usePathname();

  if (pathname === "/login") {
    return null;
  }

  return (
    <aside className="flex flex-col w-64 min-h-screen border-r border-stone-200 bg-white p-4 shrink-0 print:hidden">
      <div className="mb-6 px-2">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-[#9A7838]">
          Amrin Khan
        </p>
        <h1 className="text-lg font-bold text-stone-900">Retail Inventory</h1>
        <p className="text-[11px] text-stone-500 mt-0.5">
          Mumbai • Delhi • Vadodara
        </p>
      </div>

      <nav className="flex-1 space-y-1">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const isActive =
            href === "/"
              ? pathname === "/"
              : pathname === href || pathname.startsWith(`${href}/`);

          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? "bg-[#1C1B1A] text-[#FAF7F2]"
                  : "text-stone-700 hover:bg-[#FAF7F2] hover:text-stone-900"
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? "text-[#D4AF37]" : "text-stone-500"
                }`}
              />
              <span className="truncate">{label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto pt-4">
        <SidebarUserCard />
      </div>
    </aside>
  );
}
