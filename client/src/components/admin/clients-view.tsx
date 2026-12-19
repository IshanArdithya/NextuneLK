"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDownUp,
  Check,
  ChevronRight,
  Copy,
  CreditCard,
  Link2,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Power,
  QrCode,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import api, { apiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Kbd } from "@/components/ui/kbd";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/components/ui/use-toast";
import { expiryText, lastSeen, shortExpiry, stateLabel, stateTone, tidyBytes, type Client } from "@/lib/admin/clients";
import AddClientModal from "@/components/dashboard/add-client-modal";
import EditClientModal from "@/components/dashboard/edit-client-modal";
import QRCodeModal from "@/components/dashboard/qr-code-modal";
import PaymentModal from "@/components/dashboard/payment-modal";
import ResetCycleModal from "@/components/dashboard/reset-cycle-modal";
import DeleteClientDialog from "@/components/dashboard/delete-client-dialog";
import LinkCustomerModal from "@/components/dashboard/link-customer-modal";
import { useAdminData } from "./admin-data";
import { LinkReportNotice } from "./link-report";
import { EmptyState, FilterTabs, Meter, Monogram, Num, PageHeader, Parts, Pill, Sep } from "./kit";

type Tab = "all" | "attention" | "online" | "waiting" | "ended" | "off";
type Sort = "urgent" | "name" | "used" | "ends" | "seen";

const tabs: { id: Tab; label: string; test: (c: Client) => boolean }[] = [
  { id: "all", label: "All", test: () => true },
  { id: "attention", label: "Needs attention", test: (c) => c.needsAttention },
  { id: "online", label: "Online", test: (c) => c.isOnline },
  { id: "waiting", label: "Not started", test: (c) => c.state === "waiting" },
  { id: "ended", label: "Ended", test: (c) => c.enable && (c.state === "ended" || c.state === "data") },
  { id: "off", label: "Turned off", test: (c) => !c.enable },
];

const sorts: { id: Sort; label: string }[] = [
  { id: "urgent", label: "Most urgent" },
  { id: "ends", label: "Ends soonest" },
  { id: "used", label: "Most data used" },
  { id: "seen", label: "Last online" },
  { id: "name", label: "Name" },
];

function endsAt(c: Client) {
  if (c.expiry.type !== "fixed" || !c.expiry.date) return Number.POSITIVE_INFINITY;
  return new Date(c.expiry.date).getTime();
}

const wide = "(min-width: 1280px)";
function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(wide);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(wide).matches,
    () => true,
  );
}

type Dialog =
  | { kind: "add" }
  | { kind: "edit"; client: Client }
  | { kind: "qr"; client: Client; inbound: number }
  | { kind: "payments"; client: Client }
  | { kind: "renew"; client: Client }
  | { kind: "delete"; client: Client }
  | { kind: "link"; client: Client }
  | { kind: "power"; clients: Client[]; enable: boolean }
  | null;

export default function ClientsView() {
  const { clients, inbounds, loading, error, refresh } = useAdminData();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const isWide = useWide();
  const { toast } = useToast();

  const [tab, setTab] = useState<Tab>(() => (tabs.some((t) => t.id === params.get("tab")) ? (params.get("tab") as Tab) : "all"));
  const [query, setQuery] = useState("");
  const [inbound, setInbound] = useState("all");
  const [sort, setSort] = useState<Sort>("urgent");
  const [selectedName, setSelectedName] = useState<string | null>(() => params.get("c"));
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<Dialog>(() => (params.get("new") ? { kind: "add" } : null));
  const [syncing, setSyncing] = useState(false);
  const search = useRef<HTMLInputElement>(null);

  // Opening a client from search or the overview: follow the address.
  const linked = params.get("c");
  const [lastLinked, setLastLinked] = useState(linked);
  if (linked !== lastLinked) {
    setLastLinked(linked);
    if (linked) setSelectedName(linked);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/input|textarea|select/i.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const counts = useMemo(() => Object.fromEntries(tabs.map((t) => [t.id, clients.filter(t.test).length])) as Record<Tab, number>, [clients]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const test = tabs.find((t) => t.id === tab)!.test;
    const list = clients.filter(
      (c) =>
        test(c) &&
        (inbound === "all" || c.inbounds.some((i) => String(i.id) === inbound)) &&
        (!q || [c.email, c.customerName, c.customerEmail, c.comment].some((v) => v?.toLowerCase().includes(q))),
    );
    if (sort === "name") list.sort((a, b) => a.email.localeCompare(b.email));
    if (sort === "used") list.sort((a, b) => b.traffic.totalUsed - a.traffic.totalUsed);
    if (sort === "ends") list.sort((a, b) => endsAt(a) - endsAt(b));
    if (sort === "seen") list.sort((a, b) => Number(b.isOnline) - Number(a.isOnline) || b.lastOnline - a.lastOnline);
    return list;
  }, [clients, tab, query, inbound, sort]);

  const selected = clients.find((c) => c.email === selectedName) ?? null;
  const picked = clients.filter((c) => checked.has(c.email));

  const select = useCallback(
    (c: Client | null) => {
      setSelectedName(c?.email ?? null);
      if (!c && params.get("c")) router.replace(pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const toggleChecked = (name: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  const allChecked = rows.length > 0 && rows.every((c) => checked.has(c.email));
  const toggleAll = () => setChecked(allChecked ? new Set() : new Set(rows.map((c) => c.email)));

  const sync = async () => {
    setSyncing(true);
    try {
      const res = await api.post("/admin/client/sync");
      toast({ title: "Synced with the panel", description: res.data.msg });
      await refresh();
    } catch (err) {
      toast({ title: "Sync failed", description: apiError(err), variant: "destructive" });
    } finally {
      setSyncing(false);
    }
  };

  const close = () => setDialog(null);
  const done = () => void refresh();
  const online = clients.filter((c) => c.isOnline).length;

  const detail = selected && (
    <ClientDetail
      client={selected}
      onClose={() => select(null)}
      onAction={(d) => setDialog(d)}
    />
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Clients"
        description={loading ? "Loading from the panel…" : `${clients.length} clients on ${inbounds.length} inbounds, ${online} online now`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={sync} disabled={syncing} title="Match customer links with the clients on the panel">
              {syncing ? <Loader2 className="animate-spin" /> : <ArrowDownUp />} Sync
            </Button>
            <Button size="sm" onClick={() => setDialog({ kind: "add" })} disabled={inbounds.length === 0}>
              <Plus /> New client
            </Button>
          </>
        }
      />

      <LinkReportNotice
        onPick={(name) => {
          const client = clients.find((c) => c.email === name);
          if (client) setDialog({ kind: "link", client });
          else toast({ title: `${name} isn't on the panel any more`, variant: "destructive" });
        }}
      />

      <FilterTabs label="Filter clients" value={tab} onChange={(t) => { setTab(t); setChecked(new Set()); }} items={tabs.map((t) => ({ id: t.id, label: t.label, count: loading ? undefined : counts[t.id] }))} />

      <div className="flex gap-5">
        <section aria-label="Client list" className="min-w-0 flex-1 overflow-hidden rounded-xl border bg-card">
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            <label className="relative min-w-[200px] flex-1">
              <span className="sr-only">Search clients</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input ref={search} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, customer or comment" className="h-9 pl-9 pr-10" />
              {query ? (
                <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:text-foreground">
                  <X className="size-3.5" />
                </button>
              ) : (
                <Kbd className="absolute right-2.5 top-1/2 hidden -translate-y-1/2 sm:inline-flex">/</Kbd>
              )}
            </label>
            <Select value={inbound} onValueChange={setInbound}>
              <SelectTrigger size="sm" className="h-9 w-auto min-w-[150px]" aria-label="Inbound">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All inbounds</SelectItem>
                {inbounds.map((ib) => (
                  <SelectItem key={ib.id} value={String(ib.id)}>
                    {ib.remark}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
              <SelectTrigger size="sm" className="h-9 w-auto min-w-[140px]" aria-label="Sort by">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sorts.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {picked.length > 0 && (
            <div role="region" aria-label="Selected clients" className="flex flex-wrap items-center gap-2 border-b bg-accent px-3 py-2 text-sm text-accent-foreground">
              <span className="mr-auto font-medium">{picked.length} selected</span>
              <Button size="sm" variant="outline" className="h-8 bg-card" onClick={() => setDialog({ kind: "power", clients: picked, enable: true })}>
                Turn on
              </Button>
              <Button size="sm" variant="outline" className="h-8 bg-card" onClick={() => setDialog({ kind: "power", clients: picked, enable: false })}>
                Turn off
              </Button>
              <Button size="sm" variant="ghost" className="h-8" onClick={() => setChecked(new Set())}>
                Clear
              </Button>
            </div>
          )}

          {error && !loading && clients.length === 0 ? (
            <EmptyState title="Could not load clients" action={<Button variant="outline" size="sm" onClick={() => void refresh()}>Try again</Button>}>
              {error}
            </EmptyState>
          ) : loading ? (
            <TableSkeleton />
          ) : rows.length === 0 ? (
            <EmptyState icon={<Users />} title={query ? `No client matches “${query}”` : "No clients here"}>
              {query ? "Try a different name, or clear the search." : "Clients in this group will show up here."}
            </EmptyState>
          ) : (
            <>
              <table className="hidden w-full table-fixed text-sm md:table">
                <thead>
                  <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                    <th scope="col" className="w-11 py-2 pl-3">
                      <Checkbox checked={allChecked} onCheckedChange={toggleAll} aria-label="Select all shown" />
                    </th>
                    <th scope="col" className="px-2 py-2 font-medium">Client</th>
                    <th scope="col" className="w-[124px] px-2 py-2 font-medium">State</th>
                    <th scope="col" className="w-[24%] px-2 py-2 font-medium">Data used</th>
                    <th scope="col" className="w-[92px] px-2 py-2 font-medium">Ends</th>
                    <th scope="col" className="hidden w-[150px] px-2 py-2 font-medium 2xl:table-cell">Inbound</th>
                    <th scope="col" className={cn("w-[120px] px-2 py-2 font-medium", selected && isWide ? "hidden" : "hidden lg:table-cell")}>Last online</th>
                    <th scope="col" className="w-12 py-2 pr-3"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((c) => {
                    const on = selected?.email === c.email;
                    return (
                      <tr key={c.email} onClick={() => select(c)} className={cn("cursor-pointer transition-colors", on ? "bg-accent/70" : checked.has(c.email) ? "bg-muted/50" : "hover:bg-muted/40")}>
                        <td className="py-2 pl-3" onClick={(e) => e.stopPropagation()}>
                          <Checkbox checked={checked.has(c.email)} onCheckedChange={() => toggleChecked(c.email)} aria-label={`Select ${c.email}`} />
                        </td>
                        <td className="px-2 py-2">
                          <button type="button" onClick={(e) => { e.stopPropagation(); select(c); }} className="flex w-full min-w-0 items-center gap-2.5 text-left outline-none focus-visible:underline">
                            <Monogram name={c.email} online={c.isOnline} />
                            <span className="min-w-0">
                              <span className="block truncate font-medium">{c.email}</span>
                              <span className="block truncate text-xs text-muted-foreground">{c.customerName || c.customerEmail || (c.comment ? c.comment : "No customer")}</span>
                            </span>
                          </button>
                        </td>
                        <td className="px-2 py-2">
                          <Pill tone={stateTone[c.state]}>{stateLabel[c.state]}</Pill>
                        </td>
                        <td className="px-2 py-2">
                          <Usage c={c} />
                        </td>
                        <td className={cn("whitespace-nowrap px-2 py-2", c.state === "ended" ? "text-bad" : c.state === "soon" ? "font-medium text-warn" : "")}>{shortExpiry(c)}</td>
                        <td className="hidden max-w-[160px] truncate px-2 py-2 text-muted-foreground 2xl:table-cell">
                          {c.inbounds[0]?.remark}
                          {c.inbounds.length > 1 && <span className="ml-1 text-xs">+{c.inbounds.length - 1}</span>}
                        </td>
                        <td className={cn("whitespace-nowrap px-2 py-2 text-muted-foreground", selected && isWide ? "hidden" : "hidden lg:table-cell", c.isOnline && "font-medium text-good")}>{lastSeen(c)}</td>
                        <td className="py-2 pr-3 text-right" onClick={(e) => e.stopPropagation()}>
                          <RowMenu client={c} onAction={setDialog} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <ul className="divide-y md:hidden">
                {rows.map((c) => (
                  <li key={c.email} className="flex items-center gap-1 pr-2">
                    <span className="pl-3" onClick={(e) => e.stopPropagation()}>
                      <Checkbox checked={checked.has(c.email)} onCheckedChange={() => toggleChecked(c.email)} aria-label={`Select ${c.email}`} />
                    </span>
                    <button type="button" onClick={() => select(c)} className="flex min-w-0 flex-1 items-center gap-3 px-2 py-3 text-left">
                      <Monogram name={c.email} online={c.isOnline} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium">{c.email}</span>
                          <Pill tone={stateTone[c.state]} className="h-5 px-1.5 text-[11px]">{stateLabel[c.state]}</Pill>
                        </span>
                        <span className="mt-1 flex items-center text-xs text-muted-foreground">
                          <span className="truncate">{c.customerName || "No customer"}</span>
                          <Sep />
                          <span className="shrink-0">{c.traffic.totalLimit > 0 ? `${Math.round(c.traffic.percentUsed)}% used` : tidyBytes(c.traffic.totalUsedFormatted)}</span>
                          <Sep />
                          <span className="shrink-0">{shortExpiry(c)}</span>
                        </span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
              <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
                Showing {rows.length} of {clients.length}
              </p>
            </>
          )}
        </section>

        {isWide && selected && (
          <aside aria-label="Client details" className="sticky top-8 h-fit max-h-[calc(100dvh-4rem)] w-[380px] shrink-0 overflow-y-auto rounded-xl border bg-card">
            {detail}
          </aside>
        )}
      </div>

      {!isWide && (
        <Sheet open={!!selected} onOpenChange={(o) => !o && select(null)}>
          <SheetContent side="right" showCloseButton={false} className="w-full gap-0 overflow-y-auto p-0 sm:max-w-[420px]">
            <SheetTitle className="sr-only">{selected?.email ?? "Client"}</SheetTitle>
            <SheetDescription className="sr-only">Details and actions for this client</SheetDescription>
            {detail}
          </SheetContent>
        </Sheet>
      )}

      <AddClientModal open={dialog?.kind === "add"} inboundId={inbounds[0]?.id ?? null} protocol={inbounds[0]?.protocol ?? ""} inbounds={inbounds} onClose={() => { close(); if (params.get("new")) router.replace(pathname, { scroll: false }); }} onSuccess={done} />
      <EditClientModal open={dialog?.kind === "edit"} client={dialog?.kind === "edit" ? dialog.client : null} inboundId={dialog?.kind === "edit" ? dialog.client.inboundId : null} onClose={close} onSuccess={done} />
      {dialog?.kind === "qr" && (() => {
        const ib = dialog.client.inbounds.find((i) => i.id === dialog.inbound) ?? dialog.client.inbounds[0];
        return <QRCodeModal open client={dialog.client} inboundRemark={ib.remark} inboundProtocol={ib.protocol} inboundPort={ib.port} streamSettings={ib.streamSettings} onClose={close} />;
      })()}
      <PaymentModal
        open={dialog?.kind === "payments"}
        customerId={dialog?.kind === "payments" ? dialog.client.customerId ?? "" : ""}
        customerName={dialog?.kind === "payments" ? dialog.client.customerName ?? "" : ""}
        customerEmail={dialog?.kind === "payments" ? dialog.client.customerEmail ?? "" : ""}
        clientEmail={dialog?.kind === "payments" ? dialog.client.email : ""}
        inboundId={dialog?.kind === "payments" ? dialog.client.inboundId : null}
        onClose={close}
      />
      <ResetCycleModal open={dialog?.kind === "renew"} client={dialog?.kind === "renew" ? dialog.client : null} inboundId={dialog?.kind === "renew" ? dialog.client.inboundId : null} onClose={close} onSuccess={done} />
      <DeleteClientDialog open={dialog?.kind === "delete"} client={dialog?.kind === "delete" ? dialog.client : null} inboundId={dialog?.kind === "delete" ? dialog.client.inboundId : null} onClose={close} onSuccess={() => { done(); select(null); }} />
      <LinkCustomerModal open={dialog?.kind === "link"} client={dialog?.kind === "link" ? dialog.client : null} onClose={close} onSuccess={done} />
      <PowerDialog
        target={dialog?.kind === "power" ? dialog : null}
        onClose={close}
        onDone={() => {
          setChecked(new Set());
          done();
        }}
      />
    </div>
  );
}

function Usage({ c }: { c: Client }) {
  const pct = c.traffic.percentUsed;
  return c.traffic.totalLimit > 0 ? (
    <div>
      <div className="mb-1 flex justify-between gap-2 text-xs">
        <Num className="font-medium">{tidyBytes(c.traffic.totalUsedFormatted)}</Num>
        <span className="text-muted-foreground">of {tidyBytes(c.traffic.totalLimitFormatted)}</span>
      </div>
      <Meter value={pct} tone={pct >= 100 ? "bad" : pct >= 90 ? "warn" : "brand"} label={`${c.email} data used`} />
    </div>
  ) : (
    <span className="text-xs">
      <Num className="font-medium">{tidyBytes(c.traffic.totalUsedFormatted)}</Num> <span className="text-muted-foreground">used, no limit</span>
    </span>
  );
}

function RowMenu({ client: c, onAction }: { client: Client; onAction: (d: Dialog) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${c.email}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onSelect={() => onAction({ kind: "renew", client: c })} disabled={!c.customerId}>
          <RotateCcw /> Renew
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onAction({ kind: "qr", client: c, inbound: c.inbounds[0].id })}>
          <QrCode /> Connection link and QR
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onAction({ kind: "edit", client: c })}>
          <Pencil /> Edit
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onAction({ kind: "link", client: c })}>
          <Link2 /> {c.customerId ? "Change customer" : "Link to a customer"}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onAction({ kind: "payments", client: c })} disabled={!c.customerId}>
          <CreditCard /> Payments
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onAction({ kind: "power", clients: [c], enable: !c.enable })}>
          <Power /> {c.enable ? "Turn off" : "Turn on"}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={() => onAction({ kind: "delete", client: c })}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ClientDetail({ client: c, onClose, onAction }: { client: Client; onClose: () => void; onAction: (d: Dialog) => void }) {
  const [copied, setCopied] = useState(false);
  const pct = c.traffic.percentUsed;
  const copySub = async () => {
    await navigator.clipboard.writeText(c.subId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex flex-col">
      <div className="flex items-start gap-3 border-b p-4">
        <Monogram name={c.email} online={c.isOnline} className="size-10 text-xs" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold">{c.email}</h2>
          <p className="truncate text-[13px] text-muted-foreground">
            {c.customerName || c.customerEmail ? (
              <>Customer: <span className="text-foreground">{c.customerName || c.customerEmail}</span></>
            ) : (
              "No customer linked"
            )}
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close details">
          <X />
        </Button>
      </div>

      <div className="flex flex-col gap-4 p-4">
        <div className="flex flex-wrap gap-1.5">
          <Pill tone={stateTone[c.state]}>{stateLabel[c.state]}</Pill>
          <Pill tone={c.isOnline ? "good" : "neutral"} dot={false}>{lastSeen(c)}</Pill>
        </div>

        <div className="rounded-lg border bg-muted/30 p-3.5">
          <p className="text-xs text-muted-foreground">Data used this cycle</p>
          <p className="mt-0.5 text-2xl font-medium tabular-nums tracking-tight">
            {tidyBytes(c.traffic.totalUsedFormatted)}
            <span className="ml-1.5 text-sm font-normal text-muted-foreground">{c.traffic.totalLimit > 0 ? `of ${tidyBytes(c.traffic.totalLimitFormatted)}` : "no limit"}</span>
          </p>
          {c.traffic.totalLimit > 0 && <Meter className="mt-2.5 h-2" value={pct} tone={pct >= 100 ? "bad" : pct >= 90 ? "warn" : "brand"} label="Data used" />}
          <p className="mt-2 text-xs text-muted-foreground">
            <Parts parts={[`${tidyBytes(c.traffic.downFormatted)} down`, `${tidyBytes(c.traffic.upFormatted)} up`]} />
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
          <Fact label="Plan ends" value={expiryText(c)} tone={c.state === "ended" ? "text-bad" : c.state === "soon" ? "text-warn" : undefined} />
          <Fact label="Device limit" value={c.limitIp > 0 ? `${c.limitIp} at once` : "No limit"} />
          <Fact label={c.inbounds.length > 1 ? "Inbounds" : "Inbound"} value={c.inbounds.map((i) => i.remark).join(", ")} />
          <Fact label="Flow" value={c.flow || "None"} />
          {c.comment && <Fact label="Comment" value={c.comment} wide />}
        </dl>

        <div className="grid grid-cols-2 gap-2">
          <Button onClick={() => onAction({ kind: "renew", client: c })} disabled={!c.customerId} title={c.customerId ? undefined : "Link a customer first"}>
            <RotateCcw /> Renew
          </Button>
          <Button variant="outline" onClick={() => onAction({ kind: "qr", client: c, inbound: c.inbounds[0].id })}>
            <QrCode /> Link and QR
          </Button>
          <Button variant="outline" onClick={() => onAction({ kind: "edit", client: c })}>
            <Pencil /> Edit
          </Button>
          <Button variant="outline" onClick={() => onAction({ kind: "payments", client: c })} disabled={!c.customerId}>
            <CreditCard /> Payments
          </Button>
        </div>
        {!c.customerId && (
          <button type="button" onClick={() => onAction({ kind: "link", client: c })} className="flex items-center gap-3 rounded-lg border border-dashed p-3 text-left text-[13px] transition-colors hover:bg-muted/50">
            <Link2 className="size-4 shrink-0 text-brand" aria-hidden />
            <span>
              <span className="block font-medium">Link to a customer</span>
              <span className="text-muted-foreground">Needed to renew and to record payments.</span>
            </span>
          </button>
        )}

        {c.subId && (
          <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-[13px]">
            <span className="text-muted-foreground">Sub ID</span>
            <span className="min-w-0 flex-1 truncate font-mono text-xs">{c.subId}</span>
            <button type="button" onClick={copySub} aria-label="Copy sub ID" className="grid size-7 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground">
              {copied ? <Check className="size-3.5 text-good" /> : <Copy className="size-3.5" />}
            </button>
          </div>
        )}

        <div className="flex gap-2 border-t pt-4">
          {c.customerId && (
            <Button variant="ghost" size="sm" onClick={() => onAction({ kind: "link", client: c })}>
              <Link2 /> Change customer
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => onAction({ kind: "power", clients: [c], enable: !c.enable })}>
            <Power /> {c.enable ? "Turn off" : "Turn on"}
          </Button>
          <Button variant="ghost" size="sm" className="ml-auto text-bad hover:bg-bad/10 hover:text-bad" onClick={() => onAction({ kind: "delete", client: c })}>
            <Trash2 /> Delete
          </Button>
        </div>
      </div>
    </div>
  );
}

function Fact({ label, value, tone, wide }: { label: string; value: string; tone?: string; wide?: boolean }) {
  return (
    <div className={cn("min-w-0", wide && "col-span-2")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("break-words font-medium", tone)}>{value}</dd>
    </div>
  );
}

/** Turning clients on or off, one or many, after a confirmation. */
function PowerDialog({ target, onClose, onDone }: { target: { clients: Client[]; enable: boolean } | null; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const n = target?.clients.length ?? 0;
  const one = n === 1 ? target!.clients[0].email : null;

  const run = async () => {
    if (!target) return;
    setBusy(true);
    let failed = 0;
    for (const c of target.clients) {
      try {
        await api.put("/admin/client/update", { email: c.email, enable: target.enable });
      } catch {
        failed++;
      }
    }
    setBusy(false);
    onClose();
    onDone();
    if (failed) toast({ title: `${failed} of ${n} could not be changed`, description: "Check the panel and try again.", variant: "destructive" });
    else toast({ title: `${one ?? `${n} clients`} turned ${target.enable ? "on" : "off"}` });
  };

  return (
    <AlertDialog open={!!target} onOpenChange={(o) => !o && !busy && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Turn {target?.enable ? "on" : "off"} {one ?? `${n} clients`}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {target?.enable ? "They can connect again straight away." : "They lose their connection straight away and cannot reconnect until turned on."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              void run();
            }}
            disabled={busy}
            className={target?.enable ? "" : "bg-bad text-white hover:bg-bad/90"}
          >
            {busy && <Loader2 className="animate-spin" />}
            Turn {target?.enable ? "on" : "off"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function TableSkeleton() {
  return (
    <div className="divide-y">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="size-8 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-40" />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="hidden h-3 w-32 md:block" />
          <Skeleton className="h-5 w-16" />
        </div>
      ))}
    </div>
  );
}
