"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CircleCheck, Plus, RefreshCw } from "lucide-react";
import api from "@/lib/api";
import { adminUrl } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { expiryText, formatBytes, formatMoney, stateLabel, stateTone, tidyBytes, type Client } from "@/lib/admin/clients";
import type { Payment, ServerStatus } from "@/lib/admin/types";
import { useAdminData } from "./admin-data";
import { BarChart, type Bar } from "./bar-chart";
import { EmptyState, Meter, Monogram, Num, PageHeader, Panel, Parts, Pill } from "./kit";

const MONTHS = 12;

function monthKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}`;
}

function paidAt(p: Payment) {
  return new Date(p.paymentDate ?? p.createdAt);
}

/** Paid LKR per calendar month, the oldest first, ending with this month. */
function revenueByMonth(payments: Payment[], now: Date): Bar[] {
  const sums = new Map<string, number>();
  for (const p of payments) {
    if (p.status !== "PAID") continue;
    const k = monthKey(paidAt(p));
    sums.set(k, (sums.get(k) ?? 0) + p.amountPaid);
  }
  return Array.from({ length: MONTHS }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (MONTHS - 1 - i), 1);
    return {
      label: d.toLocaleDateString("en-GB", { month: "short" }),
      name: i === MONTHS - 1 ? `${d.toLocaleDateString("en-GB", { month: "long" })} so far` : d.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
      value: sums.get(monthKey(d)) ?? 0,
    };
  });
}

function attentionReason(c: Client): string[] {
  const used = `${tidyBytes(c.traffic.totalUsedFormatted)} of ${tidyBytes(c.traffic.totalLimitFormatted)} used`;
  switch (c.state) {
    case "data":
      return [`Used all ${tidyBytes(c.traffic.totalLimitFormatted)}`, expiryText(c)];
    case "ended":
      return [expiryText(c), c.isOnline ? "Still connecting" : ""];
    case "soon":
      return [expiryText(c), c.traffic.totalLimit > 0 ? used : "No data limit"];
    case "low":
      return [used, expiryText(c)];
    default:
      return [expiryText(c)];
  }
}

function uptime(seconds: number) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  return d > 0 ? `${d}d ${h}h` : `${h}h ${Math.floor((seconds % 3600) / 60)}m`;
}

export default function Overview() {
  const { clients, inbounds, status, loading, error, refresh } = useAdminData();
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [now] = useState(() => new Date());

  useEffect(() => {
    let live = true;
    api
      .get("/admin/payments/all", { params: { limit: 10000, sortBy: "newest" } })
      .then((res) => live && setPayments(res.data.obj ?? []))
      .catch(() => live && setPayments([]));
    return () => {
      live = false;
    };
  }, []);

  const attention = useMemo(() => clients.filter((c) => c.needsAttention), [clients]);
  const enabled = clients.filter((c) => c.enable);
  const online = clients.filter((c) => c.isOnline).length;
  const active = clients.filter((c) => c.state === "active" || c.state === "soon" || c.state === "low").length;
  const revenue = useMemo(() => revenueByMonth(payments ?? [], now), [payments, now]);
  const thisMonth = revenue[MONTHS - 1]?.value ?? 0;
  const lastMonth = revenue[MONTHS - 2]?.value ?? 0;
  const unpaid = (payments ?? []).filter((p) => p.status === "UNPAID");
  const unpaidSum = unpaid.reduce((s, p) => s + p.amountPaid, 0);
  const recent = (payments ?? []).slice().sort((a, b) => paidAt(b).getTime() - paidAt(a).getTime()).slice(0, 6);
  const traffic = inbounds.reduce((s, i) => s + i.up + i.down, 0);

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  const today = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Overview"
        description={
          loading ? today : (
            <>
              <Parts parts={[today, attention.length === 0 ? "Nothing needs you right now" : <span className="font-medium text-foreground">{attention.length} {attention.length === 1 ? "client needs" : "clients need"} attention</span>]} />
            </>
          )
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={onRefresh} disabled={refreshing}>
              <RefreshCw className={cn(refreshing && "animate-spin")} /> Refresh
            </Button>
            <Button size="sm" asChild>
              <Link href={`${adminUrl("/clients")}?new=1`}>
                <Plus /> New client
              </Link>
            </Button>
          </>
        }
      />

      {error && !loading && (
        <div role="alert" className="rounded-xl border border-bad/30 bg-bad/8 px-4 py-3 text-sm text-bad">
          {error}
        </div>
      )}

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-6 xl:grid-cols-5">
        <Stat label="Online now" loading={loading} value={<Num>{online}</Num>} note={`of ${enabled.length} turned on`} live={online > 0} />
        <Stat label="Active clients" loading={loading} value={<Num>{active}</Num>} note={`${clients.length} clients in total`} />
        <Stat
          label={`Paid in ${now.toLocaleDateString("en-GB", { month: "long" })}`}
          loading={payments === null}
          value={<Num>{formatMoney(thisMonth)}</Num>}
          note={lastMonth > 0 ? `${thisMonth >= lastMonth ? "+" : "−"}${Math.abs(Math.round(((thisMonth - lastMonth) / lastMonth) * 100))}% on last month` : "No payments last month"}
          noteTone={lastMonth > 0 ? (thisMonth >= lastMonth ? "good" : "bad") : undefined}
        />
        <Stat className="sm:col-span-3 xl:col-span-1" label="Waiting for payment" loading={payments === null} value={<Num>{formatMoney(unpaidSum)}</Num>} note={unpaid.length === 0 ? "All paid" : `${unpaid.length} unpaid`} noteTone={unpaid.length ? "warn" : "good"} />
        <Stat label="Traffic on inbounds" loading={loading} value={<Num>{formatBytes(traffic)}</Num>} note={`${inbounds.length} inbounds`} className="col-span-2 sm:col-span-3 xl:col-span-1" />
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel title="Revenue" description="Paid per month, last 12 months" id="revenue">
          {payments === null ? <Skeleton className="h-[290px] w-full" /> : <BarChart data={revenue} format={(v) => formatMoney(v)} caption="Revenue per month, last 12 months" />}
        </Panel>
        <ServerPanel status={status} loading={loading} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel
          title="Needs attention"
          description="Turned-on clients that ended, ran out, or end within 3 days"
          id="attention"
          bodyClassName="px-0 pb-1 sm:px-0"
          action={
            attention.length > 0 && (
              <Link href={`${adminUrl("/clients")}?tab=attention`} className="inline-flex items-center gap-1 text-[13px] font-medium text-brand hover:underline">
                All {attention.length} <ArrowRight className="size-3.5" />
              </Link>
            )
          }
        >
          {loading ? (
            <ListSkeleton />
          ) : attention.length === 0 ? (
            <EmptyState icon={<CircleCheck />} title="All clear">
              No client has ended or run out of data.
            </EmptyState>
          ) : (
            <ul className="divide-y">
              {attention.slice(0, 7).map((c) => (
                <li key={c.clientId || c.xuiId || c.email}>
                  <Link href={`${adminUrl("/clients")}?c=${encodeURIComponent(c.email)}`} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/50 sm:px-5">
                    <Monogram name={c.email} online={c.isOnline} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="truncate font-medium">{c.email}</span>
                        {c.customerName && <span className="hidden truncate text-[13px] text-muted-foreground sm:inline">{c.customerName}</span>}
                      </span>
                      <Parts className="block truncate text-[13px] text-muted-foreground" parts={attentionReason(c)} />
                    </span>
                    <Pill tone={stateTone[c.state]}>{stateLabel[c.state]}</Pill>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Recent payments"
          id="payments"
          bodyClassName="px-0 pb-1 sm:px-0"
          action={
            <Link href={adminUrl("/transactions")} className="inline-flex items-center gap-1 text-[13px] font-medium text-brand hover:underline">
              All <ArrowRight className="size-3.5" />
            </Link>
          }
        >
          {payments === null ? (
            <ListSkeleton />
          ) : recent.length === 0 ? (
            <EmptyState title="No payments yet">Payments you record show up here.</EmptyState>
          ) : (
            <ul className="divide-y">
              {recent.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                  <Monogram name={p.customerName || p.customerEmail || "?"} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{p.customerName || p.customerEmail || "Unknown customer"}</span>
                    <Parts className="block truncate text-[13px] text-muted-foreground" parts={[p.preset?.name ?? (p.isNewClient ? "New client" : "Renewal"), paidAt(p).toLocaleDateString("en-GB", { day: "numeric", month: "short" })]} />
                  </span>
                  <span className="text-right">
                    <Num className="block text-sm">{formatMoney(p.amountPaid, p.currency)}</Num>
                    <span className={cn("text-xs font-medium", p.status === "PAID" ? "text-good" : p.status === "UNPAID" ? "text-warn" : "text-muted-foreground")}>
                      {p.status === "PAID" ? "Paid" : p.status === "UNPAID" ? "Unpaid" : "Refunded"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Inbounds" description="Clients and traffic on each inbound" id="inbounds" bodyClassName="px-0 pb-1 sm:px-0">
        {loading ? (
          <ListSkeleton />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-y bg-muted/40 text-left text-xs text-muted-foreground">
                  <th scope="col" className="px-4 py-2 font-medium sm:px-5">Inbound</th>
                  <th scope="col" className="px-3 py-2 font-medium">Clients</th>
                  <th scope="col" className="px-3 py-2 font-medium">Online</th>
                  <th scope="col" className="w-[34%] px-3 py-2 font-medium">Traffic</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium sm:px-5">State</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {inbounds.map((ib) => {
                  const t = ib.up + ib.down;
                  return (
                    <tr key={ib.id}>
                      <td className="px-4 py-2.5 sm:px-5">
                        <span className="block font-medium">{ib.remark}</span>
                        <span className="text-xs text-muted-foreground">
                          {ib.protocol.toUpperCase()} on port <span className="font-mono">{ib.port}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <Num>{ib.clientCount}</Num>
                      </td>
                      <td className="px-3 py-2.5">
                        <Num>{ib.clients.filter((c) => c.isOnline).length}</Num>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-3">
                          <Meter value={traffic ? (t / traffic) * 100 : 0} label={`${ib.remark} share of traffic`} />
                          <Num className="w-20 shrink-0 text-right text-xs text-muted-foreground">{formatBytes(t)}</Num>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right sm:px-5">
                        <Pill tone={ib.enable ? "good" : "neutral"}>{ib.enable ? "On" : "Off"}</Pill>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

function ServerPanel({ status, loading }: { status: ServerStatus | null; loading: boolean }) {
  const running = status?.xray.state === "running";
  const rows = status
    ? [
        { label: "CPU", value: status.cpu, text: `${Math.round(status.cpu)}% of ${status.cpuCores} cores` },
        { label: "Memory", value: (status.mem.current / status.mem.total) * 100, text: `${formatBytes(status.mem.current)} of ${formatBytes(status.mem.total)}` },
        { label: "Disk", value: (status.disk.current / status.disk.total) * 100, text: `${formatBytes(status.disk.current)} of ${formatBytes(status.disk.total)}` },
      ]
    : [];
  return (
    <Panel
      title="Server"
      description={status ? `3x-ui ${status.panelVersion}, Xray ${status.xray.version}` : "The panel's host"}
      id="server"
      action={status && <Pill tone={running ? "good" : "bad"}>{running ? "Running" : "Stopped"}</Pill>}
    >
      {loading ? (
        <Skeleton className="h-[230px] w-full" />
      ) : !status ? (
        <EmptyState title="No health data">The panel did not report its server status.</EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          {rows.map((r) => (
            <div key={r.label}>
              <div className="mb-1.5 flex justify-between gap-3 text-[13px]">
                <span className="font-medium">{r.label}</span>
                <span className="text-muted-foreground">{r.text}</span>
              </div>
              <Meter value={r.value} tone={r.value >= 90 ? "bad" : r.value >= 75 ? "warn" : "brand"} label={r.label} />
            </div>
          ))}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t pt-4 text-[13px]">
            <Fact label="Uptime" value={uptime(status.uptime)} />
            <Fact label="Connections" value={`${status.tcpCount.toLocaleString()} TCP, ${status.udpCount.toLocaleString()} UDP`} />
            <Fact label="Load" value={status.loads.map((l) => l.toFixed(2)).join("  ")} />
            <Fact label="Sent / received" value={`${formatBytes(status.netTraffic.sent)} / ${formatBytes(status.netTraffic.recv)}`} />
          </dl>
          {status.xray.errorMsg && <p className="rounded-lg bg-bad/10 px-3 py-2 text-[13px] text-bad">{status.xray.errorMsg}</p>}
        </div>
      )}
    </Panel>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="truncate font-mono text-[12.5px] tabular-nums">{value}</dd>
    </div>
  );
}

function Stat({ label, value, note, noteTone, loading, live, className }: { label: string; value: React.ReactNode; note: string; noteTone?: "good" | "bad" | "warn"; loading?: boolean; live?: boolean; className?: string }) {
  return (
    <div className={cn("min-w-0 bg-card px-4 py-4 sm:col-span-2 sm:px-5 xl:col-span-1", className)}>
      <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
        {live && (
          <span className="relative flex size-2" aria-hidden>
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-good opacity-50 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2 rounded-full bg-good" />
          </span>
        )}
        {label}
      </p>
      {loading ? <Skeleton className="mt-2 h-7 w-24" /> : <p className="mt-1.5 truncate text-[22px] font-medium leading-tight">{value}</p>}
      <p className={cn("mt-1 truncate text-xs", noteTone === "good" ? "text-good" : noteTone === "bad" ? "text-bad" : noteTone === "warn" ? "text-warn" : "text-muted-foreground")}>{loading ? " " : note}</p>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-3 px-4 py-2 sm:px-5">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="size-8 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}
