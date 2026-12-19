"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import api, { apiError } from "@/lib/api";
import { ChevronRight, Eye, Loader2, MoreHorizontal, Plus, RefreshCw, Search, Trash2, Users, X } from "lucide-react";
import NewCustomerDialog from "@/components/dashboard/new-customer-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/components/ui/use-toast";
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
import { CustomerDrawer } from "@/components/dashboard/customer-drawer";
import { EmptyState, Monogram, Num, PageHeader, Pill, Sep } from "@/components/admin/kit";
import { formatMoney, type Tone } from "@/lib/admin/clients";
import { cn } from "@/lib/utils";

/** A panel client linked to the customer. */
interface LinkedClient {
  id: string;
  clientId: number;
  email: string;
}

interface Customer {
  id: string;
  email: string | null;
  name: string | null;
  status: string;
  createdAt: string;
  totalPayments: number;
  totalPaid: number;
  unpaidCount?: number;
  linkedClients: LinkedClient[];
}

interface DeletionStats {
  /** How many panel clients are linked to the customer. */
  linkedClients: number;
  unpaidPayments: number;
  totalOwed: number;
}

const LIMIT = 100;

const statuses = [
  { id: "ALL", label: "All statuses" },
  { id: "ACTIVE", label: "Active" },
  { id: "SUSPENDED", label: "Suspended" },
  { id: "ARCHIVED", label: "Archived" },
];

const sorts = [
  { id: "newest", label: "Newest first" },
  { id: "oldest", label: "Oldest first" },
  { id: "name", label: "Name" },
  { id: "email", label: "Email" },
];

const statusLabel: Record<string, string> = { ACTIVE: "Active", SUSPENDED: "Suspended", ARCHIVED: "Archived" };
const statusTone: Record<string, Tone> = { ACTIVE: "good", SUSPENDED: "warn", ARCHIVED: "neutral" };

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const displayName = (c: Customer) => c.name || c.email || "Unnamed";

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState("newest");
  const [error, setError] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const [showDeleteAlert, setShowDeleteAlert] = useState(false);
  const [selectedForDelete, setSelectedForDelete] = useState<Customer | null>(null);
  const [deletionStats, setDeletionStats] = useState<DeletionStats | null>(null);
  const [deleteCountdown, setDeleteCountdown] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);

  const openDrawer = (customer: Customer) => {
    setSelectedCustomer(customer);
    setDrawerOpen(true);
  };

  const { toast } = useToast();

  const fetchCustomers = useCallback(async () => {
    try {
      const res = await api.get("/admin/customers", {
        params: {
          search,
          status: statusFilter,
          sortBy,
          limit: LIMIT,
        },
      });
      setError(null);
      if (res.data.success) {
        setCustomers(res.data.obj);
      }
    } catch (err) {
      setError(apiError(err, "Failed to fetch customers"));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [search, statusFilter, sortBy]);

  // Wait for a short pause in typing before searching, so each keystroke is not a request.
  useEffect(() => {
    const t = window.setTimeout(() => void fetchCustomers(), search ? 250 : 0);
    return () => window.clearTimeout(t);
  }, [fetchCustomers, search]);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (showDeleteAlert && deleteCountdown > 0) {
      timer = setInterval(() => {
        setDeleteCountdown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [showDeleteAlert, deleteCountdown]);

  // "/" jumps to the search box, as on the Clients page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/input|textarea|select/i.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const initiateDelete = async (customer: Customer) => {
    setSelectedForDelete(customer);
    try {
      const res = await api.get(`/admin/customers/${customer.id}/deletion-stats`);
      if (res.data.success) {
        setDeletionStats(res.data.obj);
        setDeleteCountdown(res.data.obj.linkedClients > 0 ? 5 : 3);
        setShowDeleteAlert(true);
      }
    } catch {
      toast({ title: "Could not check this customer", description: "Failed to fetch deletion stats", variant: "destructive" });
    }
  };

  const willArchive = (selectedForDelete?.totalPayments || 0) > 0;

  const executeDelete = async () => {
    if (!selectedForDelete) return;
    setIsDeleting(true);
    try {
      const res = await api.delete(`/admin/customers/${selectedForDelete.id}`);
      toast({ title: willArchive ? "Customer archived" : "Customer deleted", description: res.data.msg || undefined });
      setShowDeleteAlert(false);
      setDrawerOpen(false);
      fetchCustomers();
    } catch (err) {
      toast({
        title: "Something went wrong",
        description: apiError(err, "Failed to delete customer"),
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const refresh = () => {
    setRefreshing(true);
    fetchCustomers();
  };

  const filtered = search.trim() !== "" || statusFilter !== "ALL";
  const clearFilters = () => {
    setSearch("");
    setStatusFilter("ALL");
  };

  const withUnpaid = customers.filter((c) => (c.unpaidCount ?? 0) > 0).length;
  const description = loading
    ? "Loading customers…"
    : filtered
      ? `${customers.length} ${customers.length === 1 ? "customer matches" : "customers match"} your filters`
      : customers.length === 0
        ? "The people who pay for clients"
        : `${customers.length} ${customers.length === 1 ? "customer" : "customers"}${withUnpaid ? `, ${withUnpaid} with unpaid payments` : ""}`;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Customers"
        description={description}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={refresh} disabled={refreshing}>
              <RefreshCw className={cn(refreshing && "animate-spin")} /> Refresh
            </Button>
            <Button size="sm" onClick={() => setNewCustomerOpen(true)}>
              <Plus /> New customer
            </Button>
          </>
        }
      />

      <NewCustomerDialog open={newCustomerOpen} onClose={() => setNewCustomerOpen(false)} onCreated={() => fetchCustomers()} />

      <section aria-label="Customer list" className="min-w-0 overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <label className="relative min-w-[200px] flex-1 basis-full sm:basis-auto">
            <span className="sr-only">Search customers</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input ref={searchRef} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or email" className="h-9 pl-9 pr-10" />
            {search ? (
              <button type="button" onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:text-foreground">
                <X className="size-3.5" />
              </button>
            ) : (
              <Kbd className="absolute right-2.5 top-1/2 hidden -translate-y-1/2 sm:inline-flex">/</Kbd>
            )}
          </label>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger size="sm" className="h-9 min-w-[140px] flex-1 sm:w-auto sm:flex-none" aria-label="Status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {statuses.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger size="sm" className="h-9 min-w-[140px] flex-1 sm:w-auto sm:flex-none" aria-label="Sort by">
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

        {loading ? (
          <TableSkeleton />
        ) : error ? (
          <EmptyState title="Could not load customers" action={<Button variant="outline" size="sm" onClick={refresh}>Try again</Button>}>
            {error}
          </EmptyState>
        ) : customers.length === 0 ? (
          filtered ? (
            <EmptyState icon={<Users />} title={search.trim() ? `No customer matches “${search.trim()}”` : "No customers with this status"} action={<Button variant="outline" size="sm" onClick={clearFilters}>Clear filters</Button>}>
              Try a different name or email, or clear the filters.
            </EmptyState>
          ) : (
            <EmptyState icon={<Users />} title="No customers yet" action={<Button size="sm" onClick={() => setNewCustomerOpen(true)}><Plus /> New customer</Button>}>
              Add one here, or link a client to a customer from the Clients page.
            </EmptyState>
          )
        ) : (
          <>
            <table className="hidden w-full table-fixed text-sm md:table">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pl-4 pr-2 font-medium">Customer</th>
                  <th scope="col" className="w-[116px] px-2 py-2 font-medium">Status</th>
                  <th scope="col" className="hidden w-[24%] px-2 py-2 font-medium lg:table-cell">Clients</th>
                  <th scope="col" className="w-[150px] px-2 py-2 text-right font-medium">Total paid</th>
                  <th scope="col" className="w-[124px] py-2 pl-6 pr-2 font-medium">Unpaid</th>
                  <th scope="col" className="hidden w-[116px] px-2 py-2 font-medium xl:table-cell">Added</th>
                  <th scope="col" className="w-12 py-2 pr-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {customers.map((c) => (
                  <tr key={c.id} onClick={() => openDrawer(c)} className={cn("cursor-pointer transition-colors hover:bg-muted/40", drawerOpen && selectedCustomer?.id === c.id && "bg-accent/70")}>
                    <td className="py-2 pl-4 pr-2">
                      <button type="button" onClick={(e) => { e.stopPropagation(); openDrawer(c); }} className="flex w-full min-w-0 items-center gap-2.5 text-left outline-none focus-visible:underline">
                        <Monogram name={displayName(c)} />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{displayName(c)}</span>
                          <span className="block truncate text-xs text-muted-foreground">{c.name ? c.email || "No email" : c.email ? "No name" : "No name or email"}</span>
                        </span>
                      </button>
                    </td>
                    <td className="px-2 py-2">
                      <Pill tone={statusTone[c.status] ?? "neutral"}>{statusLabel[c.status] ?? c.status}</Pill>
                    </td>
                    <td className="hidden px-2 py-2 lg:table-cell">
                      {c.linkedClients.length > 0 ? (
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate">{c.linkedClients[0].email}</span>
                          {c.linkedClients.length > 1 && (
                            <span className="shrink-0 text-xs text-muted-foreground" title={c.linkedClients.slice(1).map((s) => s.email).join(", ")}>
                              +{c.linkedClients.length - 1}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">None</span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right">
                      <Num className="block font-medium">{formatMoney(c.totalPaid ?? 0)}</Num>
                      <span className="block text-xs text-muted-foreground">
                        <Num>{c.totalPayments}</Num> {c.totalPayments === 1 ? "payment" : "payments"}
                      </span>
                    </td>
                    <td className="py-2 pl-6 pr-2">
                      {c.unpaidCount ? (
                        <Pill tone="bad">
                          <Num>{`${c.unpaidCount} unpaid`}</Num>
                        </Pill>
                      ) : (
                        <span className="text-muted-foreground">None</span>
                      )}
                    </td>
                    <td className="hidden whitespace-nowrap px-2 py-2 text-muted-foreground xl:table-cell">{shortDate(c.createdAt)}</td>
                    <td className="py-2 pr-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <RowMenu customer={c} onOpen={() => openDrawer(c)} onDelete={() => initiateDelete(c)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <ul className="divide-y md:hidden">
              {customers.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => openDrawer(c)} className="flex w-full min-w-0 items-center gap-3 px-3 py-3 text-left transition-colors active:bg-muted/50">
                    <Monogram name={displayName(c)} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium">{displayName(c)}</span>
                        <Num className="shrink-0 text-[13px] font-medium">{formatMoney(c.totalPaid ?? 0)}</Num>
                      </span>
                      <span className="mt-1 flex items-center text-xs text-muted-foreground">
                        {c.status !== "ACTIVE" && (
                          <>
                            <span className={cn("shrink-0", c.status === "SUSPENDED" && "text-warn")}>{statusLabel[c.status] ?? c.status}</span>
                            <Sep />
                          </>
                        )}
                        <span className="truncate">
                          {c.linkedClients.length === 0 ? "No clients" : c.linkedClients.length === 1 ? c.linkedClients[0].email : `${c.linkedClients.length} clients`}
                        </span>
                        {c.unpaidCount ? (
                          <>
                            <Sep />
                            <span className="shrink-0 font-medium text-bad">{c.unpaidCount} unpaid</span>
                          </>
                        ) : null}
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
            <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
              {customers.length >= LIMIT ? `Showing the first ${LIMIT}. Search to find others.` : `Showing ${customers.length}`}
            </p>
          </>
        )}
      </section>

      <CustomerDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        customer={selectedCustomer}
        onUpdate={fetchCustomers}
        onDelete={initiateDelete}
      />

      <AlertDialog open={showDeleteAlert} onOpenChange={setShowDeleteAlert}>
        <AlertDialogContent className="sm:max-w-[440px]">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {willArchive ? "Archive" : "Delete"} {selectedForDelete ? displayName(selectedForDelete) : "customer"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {willArchive
                ? "They have payments on record, so they will be archived instead of deleted. Their payment history stays."
                : "This removes the customer for good. It cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border bg-muted/30 p-3.5 text-[13px]">
            <div className="col-span-2 min-w-0">
              <dt className="text-xs text-muted-foreground">Email</dt>
              <dd className="truncate font-medium">{selectedForDelete?.email || "No email"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Linked clients</dt>
              <dd className={cn("font-medium", deletionStats?.linkedClients ? "text-bad" : "")}>
                <Num>{deletionStats?.linkedClients || 0}</Num>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Unpaid payments</dt>
              <dd className={cn("font-medium", deletionStats?.unpaidPayments ? "text-bad" : "")}>
                <Num>{deletionStats?.unpaidPayments || 0}</Num>
              </dd>
            </div>
            {(deletionStats?.totalOwed || 0) > 0 && (
              <div className="col-span-2 border-t pt-3">
                <dt className="text-xs text-muted-foreground">Still owed</dt>
                <dd className="font-medium text-warn">
                  <Num>{formatMoney(deletionStats?.totalOwed ?? 0)}</Num>
                </dd>
              </div>
            )}
          </dl>

          {(deletionStats?.linkedClients || 0) > 0 && (
            <p className="rounded-lg bg-bad/12 px-3 py-2 text-[13px] font-medium text-bad">
              This customer still has clients linked to them. The clients stay on the panel; they just won&apos;t belong to anyone.
            </p>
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
              {isDeleting && <Loader2 className="animate-spin" />}
              {willArchive ? "Archive" : "Delete"}
              {!isDeleting && deleteCountdown > 0 && <Num className="opacity-80">({deleteCountdown}s)</Num>}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function RowMenu({ customer: c, onOpen, onDelete }: { customer: Customer; onOpen: () => void; onDelete: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${displayName(c)}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onSelect={onOpen}>
          <Eye /> View details
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onDelete} disabled={c.status === "ARCHIVED"}>
          <Trash2 /> {c.totalPayments > 0 ? "Archive" : "Delete"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TableSkeleton() {
  return (
    <div className="divide-y" aria-busy="true" aria-label="Loading customers">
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
