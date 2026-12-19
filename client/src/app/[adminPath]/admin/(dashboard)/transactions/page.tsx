"use client";

import React, { useState, useEffect } from "react";
import api, { apiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Search,
  Download,
  Trash2,
  Check,
  RefreshCw,
  Loader2,
  CreditCard,
  MoreHorizontal,
  X,
  Calendar as CalendarIcon,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { format, startOfMonth, subDays } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/admin/clients";
import type { Tone } from "@/lib/admin/clients";
import { EmptyState, Monogram, Num, PageHeader, Parts, Pill } from "@/components/admin/kit";

interface Transaction {
  id: string;
  customerId: string | null;
  customerName: string | null;
  customerEmail: string | null;
  customer?: {
    name: string | null;
    email: string | null;
    status: string;
  } | null;
  preset?: { name: string } | null;
  inboundId: number;
  amountPaid: number;
  currency?: string;
  status: string;
  createdAt: string;
  paymentDate: string | null;
  notes: string | null;
  isNewClient: boolean;
}

const statusLabel: Record<string, string> = { PAID: "Paid", UNPAID: "Unpaid", REFUNDED: "Refunded" };
const statusTone: Record<string, Tone> = { PAID: "good", UNPAID: "warn", REFUNDED: "neutral" };

function StatusPill({ status, className }: { status: string; className?: string }) {
  return (
    <Pill tone={statusTone[status] ?? "neutral"} className={className}>
      {statusLabel[status] ?? status}
    </Pill>
  );
}

function who(t: Transaction) {
  return t.customer?.name || t.customerName || t.customer?.email || t.customerEmail || "Unknown customer";
}

function whoEmail(t: Transaction) {
  const email = t.customer?.email || t.customerEmail;
  return email && email !== who(t) ? email : null;
}

/** What the payment was for: its plan, else a new client or a renewal. */
function what(t: Transaction) {
  return t.preset?.name ?? (t.isNewClient ? "New client" : "Renewal");
}

function day(iso: string, withYear = true) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: withYear ? "numeric" : undefined });
}

function dayTime(iso: string) {
  const d = new Date(iso);
  return `${day(iso)}, ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

const quickRanges = [
  { id: "THIS_MONTH", label: "This month" },
  { id: "LAST_30", label: "Last 30 days" },
  { id: "ALL_TIME", label: "All time" },
] as const;

export default function TransactionsPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  // The filters the list on screen was loaded for; while they differ from the
  // current ones the list shows as loading.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState("newest");

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Transaction | null>(null);
  const [deleteCountdown, setDeleteCountdown] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);

  const { toast } = useToast();

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportRange, setExportRange] = useState<{
    from: Date | undefined;
    to: Date | undefined;
  }>({
    from: startOfMonth(new Date()),
    to: new Date(),
  });
  const [exportStatus, setExportStatus] = useState("ALL");
  const [selectedQuickRange, setSelectedQuickRange] = useState<string>("THIS_MONTH");
  const [isExporting, setIsExporting] = useState(false);

  // Wait for a pause in typing before searching, so each key does not reload the list.
  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const filterKey = JSON.stringify([statusFilter, search, sortBy]);
  const loading = loadedFor !== filterKey;

  // Bumped to load the list again with the same filters.
  const [version, setVersion] = useState(0);
  const fetchTransactions = (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setVersion((v) => v + 1);
  };

  useEffect(() => {
    let ignore = false;
    const key = JSON.stringify([statusFilter, search, sortBy]);
    api
      .get("/admin/payments/all", { params: { status: statusFilter, email: search, sortBy, limit: 100 } })
      .then((res) => {
        if (ignore || !res.data.success) return;
        setTransactions(res.data.obj);
        setTotal(res.data.pagination?.total ?? null);
      })
      .catch((err) => {
        if (ignore) return;
        toast({
          title: "Could not load payments",
          description: apiError(err, "Failed to fetch transactions"),
          variant: "destructive",
        });
      })
      .finally(() => {
        if (ignore) return;
        setLoadedFor(key);
        setRefreshing(false);
      });
    return () => {
      ignore = true;
    };
  }, [search, statusFilter, sortBy, version, toast]);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (deleteConfirmOpen && deleteCountdown > 0) {
      timer = setInterval(() => {
        setDeleteCountdown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [deleteConfirmOpen, deleteCountdown]);

  const handleMarkAsPaid = async (payment: Transaction) => {
    try {
      await api.put(`/admin/payments/${payment.id}`, { status: "PAID" });
      toast({ title: "Marked as paid", description: `${formatMoney(payment.amountPaid, payment.currency)} from ${who(payment)}` });
      fetchTransactions(true);
    } catch (err) {
      toast({
        title: "Could not update the payment",
        description: apiError(err, "Failed to update payment"),
        variant: "destructive",
      });
    }
  };

  const initiateDelete = (transaction: Transaction) => {
    setPendingDelete(transaction);
    setDeleteCountdown(3);
    setDeleteConfirmOpen(true);
  };

  const executeDelete = async () => {
    if (!pendingDelete) return;
    setIsDeleting(true);
    try {
      await api.delete(`/admin/payments/${pendingDelete.id}`);
      toast({ title: "Payment deleted" });
      setDeleteConfirmOpen(false);
      fetchTransactions(true);
    } catch {
      toast({
        title: "Could not delete the payment",
        description: "Try again in a moment.",
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExportCSV = async () => {
    setIsExporting(true);
    try {
      const res = await api.get("/admin/payments/all", {
        params: {
          status: exportStatus,
          startDate: exportRange.from ? format(exportRange.from, "yyyy-MM-dd") : undefined,
          endDate: exportRange.to ? format(exportRange.to, "yyyy-MM-dd") : undefined,
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
          limit: 10000,
        },
      });

      if (res.data.success) {
        const data: Transaction[] = res.data.obj;
        if (data.length === 0) {
          toast({ title: "Nothing to export", description: "No payments in that range." });
          return;
        }

        // Generate CSV
        const headers = ["ID", "Email", "Amount", "Status", "Date", "Notes", "Is New Client"];
        const rows = data.map((t) => [
          t.id,
          t.customerEmail || "N/A",
          t.amountPaid,
          t.status,
          format(new Date(t.createdAt), "yyyy-MM-dd HH:mm:ss"),
          t.notes || "",
          t.isNewClient ? "Yes" : "No",
        ]);

        const csvContent = [
          headers.join(","),
          ...rows.map((r) => r.map(val => `"${val}"`).join(",")),
        ].join("\n");

        const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `nextune-payments-${format(new Date(), "yyyy-MM-dd")}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        toast({ title: "Export ready", description: `Downloaded ${data.length} ${data.length === 1 ? "payment" : "payments"}.` });
        setExportModalOpen(false);
      }
    } catch {
      toast({ title: "Export failed", description: "Could not make the CSV file.", variant: "destructive" });
    } finally {
      setIsExporting(false);
    }
  };

  const paid = transactions.filter((t) => t.status === "PAID");
  const unpaid = transactions.filter((t) => t.status === "UNPAID");
  const paidSum = paid.reduce((acc, t) => acc + t.amountPaid, 0);
  const unpaidSum = unpaid.reduce((acc, t) => acc + t.amountPaid, 0);
  const filtered = statusFilter !== "ALL" || search !== "";
  const more = total !== null && total > transactions.length;

  const resetFilters = () => {
    setQuery("");
    setSearch("");
    setStatusFilter("ALL");
  };

  const rowMenu = (t: Transaction) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for the payment from ${who(t)}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {t.status === "UNPAID" && (
          <DropdownMenuItem onSelect={() => handleMarkAsPaid(t)}>
            <Check /> Mark as paid
          </DropdownMenuItem>
        )}
        {t.status === "UNPAID" && <DropdownMenuSeparator />}
        <DropdownMenuItem variant="destructive" onSelect={() => initiateDelete(t)}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Payments"
        description="Every payment you have recorded, paid or waiting"
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => fetchTransactions(true)} disabled={refreshing}>
              <RefreshCw className={cn(refreshing && "animate-spin")} /> Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={() => setExportModalOpen(true)}>
              <Download /> Export CSV
            </Button>
          </>
        }
      />

      <section aria-label="Totals for this list" className="grid grid-cols-2 overflow-hidden rounded-xl border bg-card sm:grid-cols-3">
        <Stat
          label="Paid"
          loading={loading}
          value={<Num>{formatMoney(paidSum)}</Num>}
          note={`${paid.length} ${paid.length === 1 ? "payment" : "payments"}`}
          noteTone={paid.length ? "good" : undefined}
          className="border-r"
        />
        <Stat
          label="Waiting for payment"
          loading={loading}
          value={<Num>{formatMoney(unpaidSum)}</Num>}
          note={unpaid.length === 0 ? "Nothing unpaid" : `${unpaid.length} unpaid`}
          noteTone={unpaid.length ? "warn" : undefined}
          className="sm:border-r"
        />
        <Stat
          label="Payments"
          loading={loading}
          value={<Num>{transactions.length}</Num>}
          note={more ? `Newest ${transactions.length} of ${total}` : filtered ? "Matching your filters" : "All recorded"}
          className="hidden sm:block"
        />
      </section>

      <section aria-label="Payment list" className="min-w-0 overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <label className="relative min-w-[200px] flex-1">
            <span className="sr-only">Search payments</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search customer name or email" className="h-9 pl-9 pr-9" />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:text-foreground">
                <X className="size-3.5" />
              </button>
            )}
          </label>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger size="sm" className="h-9 w-auto min-w-[130px] flex-1 sm:flex-none" aria-label="Status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All statuses</SelectItem>
              <SelectItem value="PAID">Paid</SelectItem>
              <SelectItem value="UNPAID">Unpaid</SelectItem>
              <SelectItem value="REFUNDED">Refunded</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger size="sm" className="h-9 w-auto min-w-[150px] flex-1 sm:flex-none" aria-label="Sort by">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest first</SelectItem>
              <SelectItem value="oldest">Oldest first</SelectItem>
              <SelectItem value="amount_desc">Largest amount</SelectItem>
              <SelectItem value="amount_asc">Smallest amount</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {loading ? (
          <ListSkeleton />
        ) : transactions.length === 0 ? (
          <EmptyState
            icon={<CreditCard />}
            title={filtered ? "No payments match" : "No payments yet"}
            action={filtered ? <Button variant="outline" size="sm" onClick={resetFilters}>Clear filters</Button> : undefined}
          >
            {filtered ? "Try a different name, or clear the filters." : "Payments you record for customers show up here."}
          </EmptyState>
        ) : (
          <>
            <table className="hidden w-full table-fixed text-sm md:table">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <th scope="col" className="px-4 py-2 font-medium">Customer</th>
                  <th scope="col" className="hidden w-[22%] px-2 py-2 font-medium lg:table-cell">For</th>
                  <th scope="col" className="w-[132px] px-2 py-2 font-medium">Date</th>
                  <th scope="col" className="w-[120px] px-2 py-2 text-right font-medium">Amount</th>
                  <th scope="col" className="w-[116px] py-2 pl-5 pr-2 font-medium">Status</th>
                  <th scope="col" className="w-12 py-2 pr-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {transactions.map((t) => (
                  <tr key={t.id} className="transition-colors hover:bg-muted/40">
                    <td className="px-4 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Monogram name={who(t)} />
                        <span className="min-w-0">
                          <span className="flex items-center gap-2">
                            <span className="truncate font-medium">{who(t)}</span>
                            {t.customer?.status === "ARCHIVED" && <Pill tone="neutral" dot={false} className="h-5 px-1.5 text-[11px]">Archived</Pill>}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            <span className="lg:hidden">{what(t)}{whoEmail(t) && ", "}</span>
                            {whoEmail(t)}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td className="hidden px-2 py-2.5 lg:table-cell">
                      <span className="block truncate">{what(t)}</span>
                      {t.notes && <span className="block truncate text-xs text-muted-foreground" title={t.notes}>{t.notes}</span>}
                    </td>
                    <td className="px-2 py-2.5">
                      <span className="block whitespace-nowrap" title={`Recorded ${dayTime(t.createdAt)}`}>{day(t.createdAt)}</span>
                      {t.status === "PAID" && t.paymentDate && day(t.paymentDate) !== day(t.createdAt) && (
                        <span className="block whitespace-nowrap text-xs text-muted-foreground" title={`Paid ${dayTime(t.paymentDate)}`}>Paid {day(t.paymentDate, false)}</span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      <Num className={cn("whitespace-nowrap font-medium", t.status === "REFUNDED" && "text-muted-foreground line-through")}>{formatMoney(t.amountPaid, t.currency)}</Num>
                    </td>
                    <td className="py-2.5 pl-5 pr-2">
                      <StatusPill status={t.status} />
                    </td>
                    <td className="py-2.5 pr-3 text-right">{rowMenu(t)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <ul className="divide-y md:hidden">
              {transactions.map((t) => (
                <li key={t.id} className="flex items-center gap-3 py-3 pl-4 pr-2">
                  <Monogram name={who(t)} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-medium">{who(t)}</span>
                      <Num className={cn("shrink-0 whitespace-nowrap text-sm font-medium", t.status === "REFUNDED" && "text-muted-foreground line-through")}>{formatMoney(t.amountPaid, t.currency)}</Num>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <Parts className="min-w-0 truncate text-xs text-muted-foreground" parts={[what(t), day(t.createdAt, false)]} />
                      <StatusPill status={t.status} className="h-5 shrink-0 px-1.5 text-[11px]" />
                    </div>
                    {t.notes && <p className="mt-1 truncate text-xs text-muted-foreground">{t.notes}</p>}
                  </div>
                  {rowMenu(t)}
                </li>
              ))}
            </ul>
            <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
              {more ? `Showing the first ${transactions.length} of ${total}. Narrow the search or export a CSV to see the rest.` : `Showing ${transactions.length} ${transactions.length === 1 ? "payment" : "payments"}`}
            </p>
          </>
        )}
      </section>

      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent className="sm:max-w-[420px]">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this payment?</AlertDialogTitle>
            <AlertDialogDescription>
              It is removed from the history and the totals. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {pendingDelete && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg border bg-muted/30 px-3.5 py-3 text-[13px]">
              <dt className="text-muted-foreground">Customer</dt>
              <dd className="truncate text-right font-medium">{who(pendingDelete)}</dd>
              <dt className="text-muted-foreground">Recorded</dt>
              <dd className="text-right">{dayTime(pendingDelete.createdAt)}</dd>
              <dt className="text-muted-foreground">Status</dt>
              <dd className="text-right">{statusLabel[pendingDelete.status] ?? pendingDelete.status}</dd>
              <dt className="text-muted-foreground">Amount</dt>
              <dd className="text-right font-medium"><Num>{formatMoney(pendingDelete.amountPaid, pendingDelete.currency)}</Num></dd>
            </dl>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-w-[140px] bg-bad text-white hover:bg-bad/90"
              disabled={deleteCountdown > 0 || isDeleting}
              onClick={(e) => {
                e.preventDefault();
                executeDelete();
              }}
            >
              {isDeleting ? (
                <Loader2 className="animate-spin" />
              ) : deleteCountdown > 0 ? (
                <Num>Delete ({deleteCountdown}s)</Num>
              ) : (
                "Delete payment"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={exportModalOpen} onOpenChange={setExportModalOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Export payments</DialogTitle>
            <DialogDescription>
              Download a CSV file you can open in Excel or Google Sheets.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-5 py-1">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">Dates</legend>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label="Quick date range">
                {quickRanges.map((r) => {
                  const on = selectedQuickRange === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        if (r.id === "THIS_MONTH") setExportRange({ from: startOfMonth(new Date()), to: new Date() });
                        if (r.id === "LAST_30") setExportRange({ from: subDays(new Date(), 30), to: new Date() });
                        if (r.id === "ALL_TIME") setExportRange({ from: undefined, to: undefined });
                        setSelectedQuickRange(r.id);
                      }}
                      className={cn(
                        "h-8 rounded-md px-2 text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                        on ? "bg-card font-medium text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs text-muted-foreground">From</span>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="h-9 justify-start px-3 font-normal" aria-label="Start date">
                        <CalendarIcon className="text-muted-foreground" />
                        {exportRange.from ? day(exportRange.from.toISOString()) : <span className="text-muted-foreground">Earliest</span>}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={exportRange.from}
                        onSelect={(date) => {
                          setExportRange(prev => ({ ...prev, from: date }));
                          setSelectedQuickRange("CUSTOM");
                        }}
                        autoFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs text-muted-foreground">To</span>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="h-9 justify-start px-3 font-normal" aria-label="End date">
                        <CalendarIcon className="text-muted-foreground" />
                        {exportRange.to ? day(exportRange.to.toISOString()) : <span className="text-muted-foreground">Latest</span>}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="end">
                      <Calendar
                        mode="single"
                        selected={exportRange.to}
                        onSelect={(date) => {
                          setExportRange(prev => ({ ...prev, to: date }));
                          setSelectedQuickRange("CUSTOM");
                        }}
                        autoFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">Uses the day each payment was recorded. Both days are included.</p>
            </fieldset>

            <div className="flex flex-col gap-2">
              <Label htmlFor="export-status">Status</Label>
              <Select value={exportStatus} onValueChange={setExportStatus}>
                <SelectTrigger id="export-status" className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All statuses</SelectItem>
                  <SelectItem value="PAID">Only paid</SelectItem>
                  <SelectItem value="UNPAID">Only unpaid</SelectItem>
                  <SelectItem value="REFUNDED">Only refunded</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setExportModalOpen(false)} disabled={isExporting}>
              Cancel
            </Button>
            <Button onClick={handleExportCSV} disabled={isExporting}>
              {isExporting ? <Loader2 className="animate-spin" /> : <Download />}
              {isExporting ? "Making the file…" : "Download CSV"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ label, value, note, noteTone, loading, className }: { label: string; value: React.ReactNode; note: string; noteTone?: "good" | "warn"; loading?: boolean; className?: string }) {
  return (
    <div className={cn("min-w-0 px-4 py-4 sm:px-5", className)}>
      <p className="text-[13px] text-muted-foreground">{label}</p>
      {loading ? <Skeleton className="mt-2 h-7 w-24" /> : <p className="mt-1.5 truncate text-[22px] font-medium leading-tight">{value}</p>}
      <p className={cn("mt-1 truncate text-xs", noteTone === "good" ? "text-good" : noteTone === "warn" ? "text-warn" : "text-muted-foreground")}>{loading ? " " : note}</p>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="divide-y">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="size-8 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-40" />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="hidden h-3 w-24 md:block" />
          <Skeleton className="h-5 w-16" />
        </div>
      ))}
    </div>
  );
}
