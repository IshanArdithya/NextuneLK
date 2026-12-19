"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ExternalLink, Loader2, LogOut, Menu, Search } from "lucide-react";
import { signOut, useSession, adminUrl, type AdminUser } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { Kbd } from "@/components/ui/kbd";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AdminDataProvider, useAdminData } from "@/components/admin/admin-data";
import { CommandMenuProvider, useOpenCommandMenu } from "@/components/admin/command-menu";
import { ThemeSwitch } from "@/components/admin/theme-switch";
import { navItems, activeNav } from "@/components/admin/nav";
import { relativeTime } from "@/lib/admin/clients";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, isPending } = useSession();

  useEffect(() => {
    if (isPending) return;
    if (!user) router.replace(adminUrl("/login"));
    else if (user.needsPasswordChange) router.replace(adminUrl("/setup"));
  }, [user, isPending, router]);

  const handleSignOut = async () => {
    try {
      await signOut();
    } finally {
      router.replace(adminUrl("/login"));
    }
  };

  if (isPending || !user || user.needsPasswordChange) {
    return (
      <div className="admin-root flex min-h-dvh items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" aria-label="Loading" />
      </div>
    );
  }

  return (
    <AdminDataProvider>
      <CommandMenuProvider onSignOut={handleSignOut}>
        <Shell user={user} onSignOut={handleSignOut}>
          {children}
        </Shell>
      </CommandMenuProvider>
    </AdminDataProvider>
  );
}

function Shell({ user, onSignOut, children }: { user: AdminUser; onSignOut: () => void; children: React.ReactNode }) {
  const pathname = usePathname();
  const active = activeNav(pathname);
  const openSearch = useOpenCommandMenu();
  const [moreOpen, setMoreOpen] = useState(false);
  const title = navItems.find((n) => n.id === active)?.title ?? "Admin";

  return (
    <div className="admin-root min-h-dvh bg-background text-foreground">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r bg-sidebar px-3 pb-3 pt-4 lg:flex">
        <Brand />
        <button
          type="button"
          onClick={openSearch}
          className="mt-4 flex h-9 items-center gap-2 rounded-lg border bg-card px-2.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Search className="size-4" aria-hidden />
          <span className="flex-1 text-left">Search</span>
          <Kbd>Ctrl K</Kbd>
        </button>
        <nav aria-label="Admin" className="mt-4 flex flex-col gap-0.5">
          {navItems.map((n) => (
            <NavLink key={n.id} item={n} active={active === n.id} />
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-3">
          <PanelHealth />
          <ThemeSwitch />
          <Account user={user} onSignOut={onSignOut} />
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/90 px-4 backdrop-blur lg:hidden">
        <Mark />
        <span className="font-semibold">{title}</span>
        <button type="button" onClick={openSearch} aria-label="Search" className="ml-auto grid size-10 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
          <Search className="size-5" />
        </button>
      </header>

      <div className="lg:pl-60">
        <main className="mx-auto w-full max-w-[1400px] px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">{children}</main>
      </div>

      <nav aria-label="Admin" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {navItems.slice(0, 4).map((n) => (
          <Link
            key={n.id}
            href={n.href}
            aria-current={active === n.id ? "page" : undefined}
            className={cn("flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", active === n.id ? "text-brand" : "text-muted-foreground")}
          >
            <n.icon className="size-5" aria-hidden />
            {n.title}
          </Link>
        ))}
        <button type="button" onClick={() => setMoreOpen(true)} className={cn("flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", active === "plans" ? "text-brand" : "text-muted-foreground")}>
          <Menu className="size-5" aria-hidden />
          More
        </button>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <SheetHeader className="px-0">
            <SheetTitle>More</SheetTitle>
            <SheetDescription className="sr-only">Other pages, theme and account</SheetDescription>
          </SheetHeader>
          <nav aria-label="More" className="flex flex-col gap-0.5">
            {navItems.slice(4).map((n) => (
              <NavLink key={n.id} item={n} active={active === n.id} onClick={() => setMoreOpen(false)} />
            ))}
          </nav>
          <PanelHealth />
          <ThemeSwitch />
          <Account user={user} onSignOut={onSignOut} />
        </SheetContent>
      </Sheet>
    </div>
  );
}

function Mark() {
  return (
    <span aria-hidden className="grid size-7 place-items-center rounded-lg bg-primary text-[13px] font-bold text-primary-foreground">
      N
    </span>
  );
}

function Brand() {
  return (
    <Link href={adminUrl()} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1">
      <Mark />
      <span className="text-[15px] font-semibold tracking-tight">NextuneLK</span>
      <span className="ml-auto rounded-md border px-1.5 py-px text-[11px] text-muted-foreground">Admin</span>
    </Link>
  );
}

function NavLink({ item, active, onClick }: { item: (typeof navItems)[number]; active: boolean; onClick?: () => void }) {
  const { clients } = useAdminData();
  const count = item.id === "clients" ? clients.length : item.id === "overview" ? clients.filter((c) => c.needsAttention).length : undefined;
  return (
    <Link
      href={item.href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors",
        active ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
      )}
    >
      <item.icon className={cn("size-4", active ? "text-brand" : "")} aria-hidden />
      {item.title}
      {count !== undefined && count > 0 && (
        <span
          className={cn("ml-auto font-mono text-[11px] tabular-nums", item.id === "overview" ? "rounded-full bg-warn/15 px-1.5 text-warn" : "text-muted-foreground")}
          aria-label={item.id === "overview" ? `${count} need attention` : `${count} clients`}
        >
          {count}
        </span>
      )}
    </Link>
  );
}

function PanelHealth() {
  const { status, loadedAt, error } = useAdminData();
  const running = status?.xray.state === "running";
  const label = error ? "Panel unreachable" : !status ? "Checking panel" : running ? "Panel online" : "Xray stopped";
  return (
    <div className="rounded-lg border bg-card px-3 py-2.5 text-xs">
      <p className="flex items-center gap-2 font-medium text-foreground">
        <span aria-hidden className={cn("size-2 rounded-full", error || (status && !running) ? "bg-bad" : status ? "bg-good" : "bg-muted-foreground/40")} />
        {label}
      </p>
      <p className="mt-0.5 text-muted-foreground">
        {status ? `3x-ui ${status.panelVersion}, ` : ""}
        {loadedAt ? `synced ${relativeTime(loadedAt).toLowerCase()}` : "not synced yet"}
      </p>
    </div>
  );
}

function Account({ user, onSignOut }: { user: AdminUser; onSignOut: () => void }) {
  return (
    <div className="flex items-center gap-2 rounded-lg px-1.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-semibold text-accent-foreground" aria-hidden>
        {(user.name || user.email).slice(0, 2).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium">{user.name || "Admin"}</p>
        <p className="truncate text-[11px] text-muted-foreground">{user.email}</p>
      </div>
      <Link href="/" aria-label="Open the public site" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
        <ExternalLink className="size-4" />
      </Link>
      <button type="button" onClick={onSignOut} aria-label="Sign out" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-bad">
        <LogOut className="size-4" />
      </button>
    </div>
  );
}
