"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import api, { apiError } from "@/lib/api";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, ChevronRight, History, Loader2, Pencil, Trash2, X } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { Monogram, Num, Parts, Pill } from "@/components/admin/kit";
import { formatMoney, type Tone } from "@/lib/admin/clients";
import { adminUrl } from "@/lib/auth";
import { cn } from "@/lib/utils";

/** A panel client linked to the customer. */
interface LinkedClient {
  id: string;
  clientId: number;
  email: string;
}

interface Payment {
  id: string;
  amountPaid: number;
  currency: string;
  status: string;
  createdAt: string;
  notes: string | null;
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
  notes?: string | null;
}

interface CustomerDrawerProps {
  open: boolean;
  onClose: () => void;
  customer: Customer | null;
  onUpdate: () => void;
  onDelete: (customer: Customer) => void;
}

const statusLabel: Record<string, string> = { ACTIVE: "Active", SUSPENDED: "Suspended", ARCHIVED: "Archived" };
const statusTone: Record<string, Tone> = { ACTIVE: "good", SUSPENDED: "warn", ARCHIVED: "neutral" };
const paymentLabel: Record<string, string> = { PAID: "Paid", UNPAID: "Unpaid", REFUNDED: "Refunded" };
const paymentTone: Record<string, Tone> = { PAID: "good", UNPAID: "warn", REFUNDED: "neutral" };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const dayTime = (iso: string) => `${day(iso)}, ${new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;

const HOLD_MS = 1300;

export function CustomerDrawer({ open, onClose, customer, onUpdate, onDelete }: CustomerDrawerProps) {
  const [mode, setMode] = useState<"VIEW" | "EDIT" | "HISTORY">("VIEW");
  const [loading, setLoading] = useState(false);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [localCustomer, setLocalCustomer] = useState<Customer | null>(null);
  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const holdTimer = useRef<number | null>(null);
  const { toast } = useToast();

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    status: "",
    notes: "",
  });

  // Each time the drawer opens on a customer, start from their saved details.
  const [shown, setShown] = useState<{ customer: Customer | null; open: boolean }>({ customer: null, open: false });
  if (shown.customer !== customer || shown.open !== open) {
    setShown({ customer, open });
    if (customer && open) {
      setLocalCustomer(customer);
      setFormData({
        name: customer.name || "",
        email: customer.email || "",
        status: customer.status || "ACTIVE",
        notes: customer.notes || "",
      });
      setMode("VIEW");
      if (customer.id !== shown.customer?.id) setPayments([]);
      setPaymentsLoading(true);
    }
  }

  const customerId = customer?.id;
  useEffect(() => {
    if (!customerId || !open) return;
    let live = true;
    (async () => {
      try {
        const res = await api.get(`/admin/payments/${customerId}`);
        if (live && res.data.success) {
          setPayments(res.data.obj);
        }
      } catch (err) {
        console.error("Failed to fetch payments:", err);
      } finally {
        if (live) setPaymentsLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [customerId, open]);

  const stopHold = useCallback(() => {
    if (holdTimer.current !== null) window.clearInterval(holdTimer.current);
    holdTimer.current = null;
    setIsHolding(false);
    setHoldProgress(0);
  }, []);

  const startHold = () => {
    if (holdTimer.current !== null || !localCustomer) return;
    const target = localCustomer;
    const started = Date.now();
    setIsHolding(true);
    holdTimer.current = window.setInterval(() => {
      const p = Math.min(100, ((Date.now() - started) / HOLD_MS) * 100);
      setHoldProgress(p);
      if (p >= 100) {
        stopHold();
        onDelete(target);
      }
    }, 20);
  };

  useEffect(() => stopHold, [stopHold]);

  const handleSave = async () => {
    if (!localCustomer) return;
    setLoading(true);
    try {
      const res = await api.put(`/admin/customers/${localCustomer.id}`, {
        name: formData.name.trim() || null,
        email: formData.email.trim() || null,
        status: formData.status,
        notes: formData.notes.trim() || null,
      });
      if (res.data.success) {
        setLocalCustomer({ ...localCustomer, ...res.data.obj });
        toast({ title: "Customer saved" });
        setMode("VIEW");
        onUpdate();
      }
    } catch (err) {
      toast({
        title: "Could not save",
        description: apiError(err, "Failed to update customer"),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  if (!customer || !localCustomer) return null;

  const c = localCustomer;
  const name = c.name || c.email || "Unnamed";
  const archived = c.status === "ARCHIVED";
  const clients = c.linkedClients ?? [];
  const verb = c.totalPayments > 0 ? "archive" : "delete";
  const lastPaid = payments.reduce<string | null>((latest, p) => (!latest || p.createdAt > latest ? p.createdAt : latest), null);

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" showCloseButton={false} className="w-full gap-0 p-0 sm:max-w-[440px]">
        <div className="flex items-start gap-3 border-b p-4">
          <Monogram name={name} className="size-10 text-xs" />
          <div className="min-w-0 flex-1">
            <SheetTitle className="truncate text-base font-semibold">{name}</SheetTitle>
            <SheetDescription className="truncate text-[13px] text-muted-foreground">
              {mode === "EDIT" ? "Editing details" : mode === "HISTORY" ? "Payment history" : c.name ? c.email || "No email" : `Customer since ${day(c.createdAt)}`}
            </SheetDescription>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close details">
            <X />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {mode === "VIEW" ? (
            <div className="flex flex-col gap-5 p-4">
              <div className="flex flex-wrap gap-1.5">
                <Pill tone={statusTone[c.status] ?? "neutral"}>{statusLabel[c.status] ?? c.status}</Pill>
                {c.unpaidCount ? (
                  <Pill tone="bad">
                    <Num>{`${c.unpaidCount} unpaid`}</Num>
                  </Pill>
                ) : null}
              </div>

              <div className="rounded-lg border bg-muted/30 p-3.5">
                <p className="text-xs text-muted-foreground">Total paid</p>
                <p className="mt-0.5 text-2xl font-medium tracking-tight">
                  <Num>{formatMoney(c.totalPaid ?? 0)}</Num>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  <Parts
                    parts={[
                      `${c.totalPayments ?? 0} ${c.totalPayments === 1 ? "payment" : "payments"}`,
                      c.unpaidCount ? <span className="text-bad">{c.unpaidCount} not paid yet</span> : "All paid",
                    ]}
                  />
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
                <Fact label="Customer since" value={day(c.createdAt)} />
                <Fact label="Last payment" value={paymentsLoading ? "…" : lastPaid ? day(lastPaid) : "None yet"} />
                {!c.email && <Fact label="Email" value="No email" />}
                {c.notes && <Fact label="Notes" value={c.notes} wide />}
              </dl>

              <section aria-labelledby="customer-clients" className="flex flex-col gap-2">
                <h3 id="customer-clients" className="text-[13px] font-medium">
                  Clients <span className="font-normal text-muted-foreground">{clients.length}</span>
                </h3>
                {clients.length > 0 ? (
                  <ul className="divide-y rounded-lg border">
                    {clients.map((client) => (
                      <li key={client.id}>
                        <Link
                          href={`${adminUrl("/clients")}?c=${encodeURIComponent(client.email)}`}
                          className="flex min-h-11 items-center gap-3 px-3 py-2 text-[13px] transition-colors hover:bg-muted/50"
                        >
                          <span className="min-w-0 flex-1 truncate font-medium">{client.email}</span>
                          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-lg border border-dashed p-3 text-[13px] text-muted-foreground">
                    No clients linked yet. Link one from the Clients page.
                  </p>
                )}
              </section>

              <section aria-labelledby="customer-payments" className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 id="customer-payments" className="text-[13px] font-medium">
                    Recent payments
                  </h3>
                  {payments.length > 0 && (
                    <button type="button" onClick={() => setMode("HISTORY")} className="text-[13px] font-medium text-brand hover:underline">
                      See all {payments.length}
                    </button>
                  )}
                </div>
                {paymentsLoading ? (
                  <PaymentsSkeleton rows={3} />
                ) : payments.length > 0 ? (
                  <ul className="divide-y rounded-lg border">
                    {payments.slice(0, 5).map((p) => (
                      <li key={p.id} className="flex items-center gap-3 px-3 py-2.5 text-[13px]">
                        <span className="min-w-0 flex-1">
                          <Num className="block font-medium">{formatMoney(p.amountPaid ?? 0, p.currency)}</Num>
                          <span className="block text-xs text-muted-foreground">{day(p.createdAt)}</span>
                        </span>
                        <Pill tone={paymentTone[p.status] ?? "neutral"}>{paymentLabel[p.status] ?? p.status}</Pill>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-lg border border-dashed p-3 text-[13px] text-muted-foreground">No payments recorded yet.</p>
                )}
              </section>
            </div>
          ) : mode === "EDIT" ? (
            <form
              id="customer-edit-form"
              className="flex flex-col gap-4 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                handleSave();
              }}
            >
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="customer-name">Name</Label>
                <Input id="customer-name" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} placeholder="e.g. Kamal Perera" />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="customer-email">Email</Label>
                <Input id="customer-email" type="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} placeholder="customer@example.com" />
                <p className="text-xs text-muted-foreground">Used for notices about their clients.</p>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="customer-status">Status</Label>
                <Select value={formData.status} onValueChange={(val) => setFormData({ ...formData, status: val })}>
                  <SelectTrigger id="customer-status" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ACTIVE">Active</SelectItem>
                    <SelectItem value="SUSPENDED">Suspended</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="customer-notes">Notes</Label>
                <Textarea
                  id="customer-notes"
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="Anything worth remembering about this customer"
                  className="min-h-[120px] resize-y"
                />
                <p className="text-xs text-muted-foreground">Only admins can see these notes.</p>
              </div>
            </form>
          ) : (
            <section aria-labelledby="customer-history" className="flex flex-col gap-2 p-4">
              <h3 id="customer-history" className="text-[13px] font-medium">
                All payments <span className="font-normal text-muted-foreground">{paymentsLoading ? "" : payments.length}</span>
              </h3>
              {paymentsLoading ? (
                <PaymentsSkeleton rows={6} />
              ) : payments.length > 0 ? (
                <ul className="divide-y rounded-lg border">
                  {payments.map((p) => (
                    <li key={p.id} className="flex items-start gap-3 px-3 py-3 text-[13px]">
                      <span className="min-w-0 flex-1">
                        <Num className="block font-medium">{formatMoney(p.amountPaid ?? 0, p.currency)}</Num>
                        <span className="block text-xs text-muted-foreground">{dayTime(p.createdAt)}</span>
                        {p.notes && <span className="mt-1 block whitespace-pre-wrap break-words text-xs text-muted-foreground">{p.notes}</span>}
                      </span>
                      <Pill tone={paymentTone[p.status] ?? "neutral"}>{paymentLabel[p.status] ?? p.status}</Pill>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg border border-dashed p-3 text-[13px] text-muted-foreground">No payments recorded yet.</p>
              )}
            </section>
          )}
        </div>

        <div className="flex flex-col gap-2 border-t p-4">
          {mode === "VIEW" ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => setMode("EDIT")} disabled={archived}>
                  <Pencil /> Edit details
                </Button>
                <Button variant="outline" onClick={() => setMode("HISTORY")}>
                  <History /> Payments
                </Button>
              </div>
              <Button
                variant="ghost"
                className="relative w-full select-none overflow-hidden text-bad hover:bg-bad/10 hover:text-bad"
                onPointerDown={startHold}
                onPointerUp={stopHold}
                onPointerLeave={stopHold}
                onPointerCancel={stopHold}
                onKeyDown={(e) => {
                  if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                    e.preventDefault();
                    startHold();
                  }
                }}
                onKeyUp={(e) => {
                  if (e.key === " " || e.key === "Enter") stopHold();
                }}
                onBlur={stopHold}
                onContextMenu={(e) => e.preventDefault()}
                disabled={archived}
                aria-label={`Press and hold to ${verb} this customer`}
              >
                <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 bg-bad/15" style={{ width: `${holdProgress}%` }} />
                <Trash2 className="relative" />
                <span className="relative">{archived ? "Archived" : isHolding ? "Keep holding…" : `Hold to ${verb}`}</span>
              </Button>
            </>
          ) : mode === "EDIT" ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => setMode("VIEW")} disabled={loading}>
                Cancel
              </Button>
              <Button type="submit" form="customer-edit-form" disabled={loading}>
                {loading && <Loader2 className="animate-spin" />}
                Save changes
              </Button>
            </div>
          ) : (
            <Button variant="outline" className="w-full" onClick={() => setMode("VIEW")}>
              <ArrowLeft /> Back to details
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Fact({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={cn("min-w-0", wide && "col-span-2")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-wrap break-words font-medium">{value}</dd>
    </div>
  );
}

function PaymentsSkeleton({ rows }: { rows: number }) {
  return (
    <div className="divide-y rounded-lg border" aria-busy="true" aria-label="Loading payments">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-3">
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3 w-16" />
          </div>
          <Skeleton className="h-6 w-14" />
        </div>
      ))}
    </div>
  );
}
