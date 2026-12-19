"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { LogOut, Moon, Plus, RefreshCw, Sun } from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { adminUrl } from "@/lib/auth";
import { stateLabel } from "@/lib/admin/clients";
import { useAdminData } from "./admin-data";
import { navItems } from "./nav";
import { tone } from "./kit";
import { stateTone } from "@/lib/admin/clients";
import { cn } from "@/lib/utils";

const CommandMenuContext = createContext<() => void>(() => {});

export const useOpenCommandMenu = () => useContext(CommandMenuContext);

/** Ctrl K: jump to a page or a client, or run a common action. */
export function CommandMenuProvider({ children, onSignOut }: { children: React.ReactNode; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { clients, refresh } = useAdminData();
  const { resolvedTheme, setTheme } = useTheme();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const run = useCallback((fn: () => void) => {
    setOpen(false);
    fn();
  }, []);

  const openMenu = useCallback(() => setOpen(true), []);
  const shown = useMemo(() => clients.slice(0, 400), [clients]);

  return (
    <CommandMenuContext.Provider value={openMenu}>
      {children}
      <CommandDialog open={open} onOpenChange={setOpen} title="Search" description="Find a client or page, or run an action" className="top-[18%] translate-y-0 sm:max-w-xl">
        <CommandInput placeholder="Search clients, pages and actions" />
        <CommandList className="max-h-[min(60vh,420px)]">
          <CommandEmpty>Nothing matches.</CommandEmpty>
          <CommandGroup heading="Actions">
            <CommandItem onSelect={() => run(() => router.push(`${adminUrl("/clients")}?new=1`))}>
              <Plus /> New client
            </CommandItem>
            <CommandItem onSelect={() => run(() => void refresh())}>
              <RefreshCw /> Refresh from the panel
            </CommandItem>
            <CommandItem onSelect={() => run(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"))}>
              {resolvedTheme === "dark" ? <Sun /> : <Moon />} Switch to {resolvedTheme === "dark" ? "light" : "dark"} theme
            </CommandItem>
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Pages">
            {navItems.map((n) => (
              <CommandItem key={n.id} onSelect={() => run(() => router.push(n.href))}>
                <n.icon /> {n.title}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Clients">
            {shown.map((c) => (
              <CommandItem key={c.clientId || c.xuiId || c.email} value={`${c.email} ${c.customerName ?? ""} ${c.customerEmail ?? ""} ${c.comment}`} onSelect={() => run(() => router.push(`${adminUrl("/clients")}?c=${encodeURIComponent(c.email)}`))}>
                <span aria-hidden className={cn("size-2 rounded-full", c.isOnline ? "bg-good" : "bg-muted-foreground/40")} />
                <span className="truncate">{c.email}</span>
                {c.customerName && <span className="truncate text-muted-foreground">{c.customerName}</span>}
                <CommandShortcut className={cn("tracking-normal", tone.text[stateTone[c.state]])}>{stateLabel[c.state]}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Account">
            <CommandItem onSelect={() => run(onSignOut)}>
              <LogOut /> Sign out
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </CommandMenuContext.Provider>
  );
}
