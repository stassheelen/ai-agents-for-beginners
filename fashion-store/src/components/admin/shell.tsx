"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes,
  ExternalLink,
  FolderTree,
  Home,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Package,
  Percent,
  Settings,
  ShoppingCart,
  Truck,
  Users,
  X,
} from "lucide-react";
import { Toaster } from "sonner";
import { logoutAction } from "@/actions/admin/auth";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/admin", label: "Огляд", icon: LayoutDashboard },
  { href: "/admin/orders", label: "Замовлення", icon: ShoppingCart },
  { href: "/admin/products", label: "Товари", icon: Package },
  { href: "/admin/suppliers", label: "Постачальники", icon: Truck },
  { href: "/admin/categories", label: "Категорії", icon: FolderTree },
  { href: "/admin/collections", label: "Колекції", icon: Layers },
  { href: "/admin/customers", label: "Клієнти", icon: Users },
  { href: "/admin/homepage", label: "Головна сторінка", icon: Home },
  { href: "/admin/banners", label: "Банери", icon: Megaphone },
  { href: "/admin/reviews", label: "Відгуки", icon: MessageSquare },
  { href: "/admin/promotions", label: "Промокоди", icon: Percent },
  { href: "/admin/inventory", label: "Склад", icon: Boxes },
  { href: "/admin/media", label: "Медіа", icon: ImageIcon },
  { href: "/admin/settings", label: "Налаштування", icon: Settings },
];

export const AdminConfig = React.createContext({ directUpload: false });

export function AdminShell({
  admin,
  directUpload,
  newOrders,
  children,
}: {
  admin: { email: string; name: string | null; role: string };
  directUpload: boolean;
  /** Orders still in status NEW, shown as a badge next to "Замовлення". */
  newOrders: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const [prevPath, setPrevPath] = React.useState(pathname);
  if (prevPath !== pathname) {
    setPrevPath(pathname);
    setOpen(false);
  }

  const nav = (
    <nav className="flex flex-1 flex-col gap-0.5 p-3">
      {NAV.map((item) => {
        const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn("flex items-center gap-3 px-3 py-2 text-[13px] transition-colors", active ? "bg-foreground text-white" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
          >
            <item.icon className="size-4" strokeWidth={1.6} />
            {item.label}
            {item.href === "/admin/orders" && newOrders > 0 && (
              <span
                className={cn("ml-auto min-w-5 rounded-full px-1.5 text-center text-[11px] font-medium leading-5", active ? "bg-white text-foreground" : "bg-foreground text-white")}
                aria-label={`Нових замовлень: ${newOrders}`}
              >
                {newOrders}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <AdminConfig.Provider value={{ directUpload }}>
    <div className="min-h-dvh bg-soft text-[13px]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-border bg-white lg:flex">
        <div className="flex h-14 items-center border-b border-border px-5">
          <Link href="/admin" className="font-display text-sm font-semibold tracking-[0.28em]">
            VELLA
          </Link>
          <span className="ml-2 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">адмін</span>
        </div>
        {nav}
        <div className="border-t border-border p-3">
          <Link href="/" target="_blank" className="flex items-center gap-3 px-3 py-2 text-muted-foreground hover:text-foreground">
            <ExternalLink className="size-4" strokeWidth={1.6} /> Відкрити магазин
          </Link>
          <form action={logoutAction}>
            <button className="flex w-full items-center gap-3 px-3 py-2 text-muted-foreground hover:text-foreground">
              <LogOut className="size-4" strokeWidth={1.6} /> Вийти
            </button>
          </form>
          <p className="truncate px-3 pt-2 text-[11px] text-muted-foreground" title={admin.email}>
            {admin.email} · {({ OWNER: "власник", ADMIN: "адміністратор", EDITOR: "редактор" } as Record<string, string>)[admin.role] ?? admin.role}
          </p>
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-white px-4 lg:hidden">
        <button onClick={() => setOpen(true)} aria-label="Меню" className="-ml-2 p-2">
          <Menu className="size-5" />
        </button>
        <span className="font-display text-sm font-semibold tracking-[0.28em]">VELLA</span>
        <Link href="/" target="_blank" aria-label="Відкрити магазин" className="p-2">
          <ExternalLink className="size-4" />
        </Link>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-64 flex-col overflow-y-auto bg-white animate-slide-in-left">
            <div className="flex h-14 items-center justify-between border-b border-border px-5">
              <span className="font-display text-sm font-semibold tracking-[0.28em]">VELLA</span>
              <button onClick={() => setOpen(false)} aria-label="Закрити">
                <X className="size-5" />
              </button>
            </div>
            {nav}
            <form action={logoutAction} className="border-t border-border p-3">
              <button className="flex w-full items-center gap-3 px-3 py-2 text-muted-foreground">
                <LogOut className="size-4" /> Вийти
              </button>
            </form>
          </div>
        </div>
      )}

      <main className="lg:pl-60">
        <div className="mx-auto max-w-[1400px] p-4 md:p-6 lg:p-8">{children}</div>
      </main>
      <Toaster position="bottom-right" toastOptions={{ classNames: { toast: "!rounded-none !font-sans" } }} />
    </div>
    </AdminConfig.Provider>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-2xl font-medium">{title}</h1>
        {description && <p className="mt-1 text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
