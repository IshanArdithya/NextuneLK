"use client";

import React, { useState, useEffect } from "react";
import api, { apiError } from "@/lib/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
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
import { CreditCard, Plus, Check, Loader2, Trash2, Pencil } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { formatMoney, type Tone } from "@/lib/admin/clients";
import { EmptyState, Num, Parts, Pill } from "@/components/admin/kit";

interface Payment {
  id: string;
  customerEmail: string;
  customerName?: string;
  inboundId: number;
  clientEmail?: string | null;
  quotaGB: number | null;
  amountPaid: number;
  currency?: string;
  paymentDate: string | null;
  status: string;
  cycleStart: string | null;
  cycleEnd: string | null;
  isNewClient: boolean;
  notes: string | null;
  createdAt: string;
  preset?: { name: string } | null;
}

interface PaymentModalProps {
  open: boolean;
  customerId?: string;
  customerName?: string;
  customerEmail?: string;
  /** The panel client the modal was opened from: only its payments are shown, and new ones are recorded for it. */
  clientEmail?: string;
  inboundId: number | null;
  onClose: () => void;
}

const statusLabel: Record<string, string> = { PAID: "Paid", UNPAID: "Unpaid", REFUNDED: "Refunded" };
const statusTone: Record<string, Tone> = { PAID: "good", UNPAID: "warn", REFUNDED: "neutral" };

function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Pill tone={statusTone[status] ?? "warn"} className={className}>
      {statusLabel[status] ?? "Unpaid"}
    </Pill>
  );
}

function when(iso: string | null) {
  if (!iso) return "No date";
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: sameYear ? undefined : "numeric" })}, ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

export default function PaymentModal({
  open,
  customerId,
  customerName,
  customerEmail,
  clientEmail,
  inboundId,
  onClose,
}: PaymentModalProps) {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [saving, setSaving] = useState(false);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [markPaidConfirmOpen, setMarkPaidConfirmOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [pendingPaidPayment, setPendingPaidPayment] = useState<Payment | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [paidCountdown, setPaidCountdown] = useState(2);
  const [deleteCountdown, setDeleteCountdown] = useState(3);
  const { toast } = useToast();

  React.useEffect(() => {
    if (markPaidConfirmOpen) {
      const timer = setInterval(() => {
        setPaidCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [markPaidConfirmOpen]);

  React.useEffect(() => {
    if (deleteConfirmOpen) {
      const timer = setInterval(() => {
        setDeleteCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [deleteConfirmOpen]);

  // Form state
  const [formAmount, setFormAmount] = useState("");
  const [formStatus, setFormStatus] = useState("UNPAID");
  const [formNotes, setFormNotes] = useState("");

  const identifier = customerId || customerEmail;
  // What the list on screen was loaded for; while it differs, it shows as loading.
  const listKey = `${identifier ?? ""}|${clientEmail ?? ""}`;
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const loading = !!identifier && loadedFor !== listKey;

  // Each time the modal opens it starts on the list, not on a half-filled form.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setFormOpen(false);
      setEditingPayment(null);
    }
  }

  // Bumped after each change to load the list again.
  const [version, setVersion] = useState(0);
  const fetchPayments = () => setVersion((v) => v + 1);

  useEffect(() => {
    if (!open || !identifier) return;
    let ignore = false;
    api
      .get(`/admin/payments/${encodeURIComponent(identifier)}`, {
        params: clientEmail ? { client: clientEmail } : undefined,
      })
      .then((res) => {
        if (!ignore && res.data.success) setPayments(res.data.obj);
      })
      .catch(() => {
        if (ignore) return;
        toast({
          title: "Could not load payments",
          description: "Try again in a moment.",
          variant: "destructive",
        });
      })
      .finally(() => {
        if (!ignore) setLoadedFor(listKey);
      });
    return () => {
      ignore = true;
    };
  }, [open, identifier, clientEmail, listKey, version, toast]);

  const handleMarkAsPaid = async (payment: Payment) => {
    try {
      await api.put(`/admin/payments/${payment.id}`, { status: "PAID" });
      toast({ title: "Marked as paid", description: formatMoney(payment.amountPaid, payment.currency) });
      fetchPayments();
    } catch {
      toast({
        title: "Could not update the payment",
        description: "Try again in a moment.",
        variant: "destructive",
      });
    }
  };

  const handleSavePayment = async () => {
    setSaving(true);
    try {
      const changes = {
        amountPaid: parseFloat(formAmount) || 0,
        status: formStatus,
        notes: formNotes || null,
      };

      if (editingPayment) {
        await api.put(`/admin/payments/${editingPayment.id}`, changes);
        toast({ title: "Payment saved" });
      } else {
        if (!customerId) {
          toast({ title: "Link a customer first", description: "Payments belong to a customer. Link this client to one, then add the payment.", variant: "destructive" });
          return;
        }
        await api.post(`/admin/payments`, { ...changes, customerId, inboundId: inboundId ?? 0, ...(clientEmail ? { clientEmail } : {}) });
        toast({ title: "Payment recorded" });
      }

      setFormOpen(false);
      setEditingPayment(null);
      fetchPayments();
    } catch (err) {
      toast({
        title: "Could not save the payment",
        description: apiError(err, "Failed to save payment"),
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePayment = async (id: string) => {
    try {
      await api.delete(`/admin/payments/${id}`);
      toast({ title: "Payment deleted" });
      fetchPayments();
    } catch {
      toast({
        title: "Could not delete the payment",
        description: "Try again in a moment.",
        variant: "destructive",
      });
    }
  };

  const startEdit = (payment: Payment) => {
    setEditingPayment(payment);
    setFormAmount(payment.amountPaid.toString());
    setFormStatus(payment.status);
    setFormNotes(payment.notes || "");
    setFormOpen(true);
  };

  const startAdd = () => {
    setEditingPayment(null);
    setFormAmount("");
    setFormStatus("UNPAID");
    setFormNotes("");
    setFormOpen(true);
  };

  const name = customerName || customerEmail || "this customer";
  const paidSum = payments.filter((p) => p.status === "PAID").reduce((s, p) => s + p.amountPaid, 0);
  const unpaidSum = payments.filter((p) => p.status === "UNPAID").reduce((s, p) => s + p.amountPaid, 0);
  const pendingDelete = payments.find((p) => p.id === pendingDeleteId);

  return (
    <>
      <Dialog open={open} onOpenChange={onClose}>
        <DialogContent className="flex max-h-[85dvh] flex-col gap-0 p-0 sm:max-w-[600px]">
          <DialogHeader className="border-b px-5 pb-4 pt-5 text-left">
            <DialogTitle>Payments</DialogTitle>
            <DialogDescription>
              {loading || payments.length === 0 ? (
                name
              ) : (
                <Parts
                  parts={[
                    name,
                    <Num key="paid" className="whitespace-nowrap">{formatMoney(paidSum)} paid</Num>,
                    unpaidSum > 0 && <Num key="unpaid" className="whitespace-nowrap text-warn">{formatMoney(unpaidSum)} unpaid</Num>,
                  ]}
                />
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {loading ? (
              <div className="flex flex-col divide-y">
                {Array.from({ length: 3 }, (_, i) => (
                  <div key={i} className="flex items-center gap-3 px-5 py-3.5">
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-28" />
                      <Skeleton className="h-3 w-40" />
                    </div>
                    <Skeleton className="h-5 w-14" />
                  </div>
                ))}
              </div>
            ) : payments.length === 0 ? (
              <EmptyState icon={<CreditCard />} title="No payments yet">
                Record what {name} paid, or still owes, for each cycle.
              </EmptyState>
            ) : (
              <ul className="divide-y">
                {payments.map((payment) => (
                  <li key={payment.id} className="flex items-center gap-3 py-3 pl-5 pr-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <Num className={cn("font-medium", payment.status === "REFUNDED" && "text-muted-foreground line-through")}>
                          {payment.amountPaid > 0 ? formatMoney(payment.amountPaid, payment.currency) : "No amount"}
                        </Num>
                        <StatusBadge status={payment.status} className="h-5 px-1.5 text-[11px]" />
                      </div>
                      <Parts
                        className="mt-1 block truncate text-xs text-muted-foreground"
                        parts={[
                          when(payment.createdAt),
                          payment.preset?.name ?? (payment.isNewClient ? "New client" : "Renewal"),
                          // From a client: flag the customer's payments that belong to no client.
                          clientEmail && !payment.clientEmail ? "Not tied to a client" : !clientEmail && payment.clientEmail ? payment.clientEmail : null,
                          payment.status === "PAID" && payment.paymentDate && payment.paymentDate.slice(0, 10) !== payment.createdAt.slice(0, 10)
                            ? `Paid ${new Date(payment.paymentDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
                            : null,
                        ]}
                      />
                      {payment.notes && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{payment.notes}</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      {payment.status === "UNPAID" && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-good hover:bg-good/10 hover:text-good"
                          aria-label="Mark as paid"
                          title="Mark as paid"
                          onClick={() => {
                            setPendingPaidPayment(payment);
                            setPaidCountdown(2);
                            setMarkPaidConfirmOpen(true);
                          }}
                        >
                          <Check />
                        </Button>
                      )}
                      <Button variant="ghost" size="icon" aria-label="Edit payment" title="Edit" onClick={() => startEdit(payment)}>
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-bad hover:bg-bad/10 hover:text-bad"
                        aria-label="Delete payment"
                        title="Delete"
                        onClick={() => {
                          setPendingDeleteId(payment.id);
                          setDeleteCountdown(3);
                          setDeleteConfirmOpen(true);
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <DialogFooter className="border-t px-5 py-4">
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            <Button onClick={startAdd} disabled={loading}>
              <Plus /> Record a payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={markPaidConfirmOpen} onOpenChange={setMarkPaidConfirmOpen}>
        <AlertDialogContent className="sm:max-w-[420px]">
          <AlertDialogHeader>
            <AlertDialogTitle>Mark as paid?</AlertDialogTitle>
            <AlertDialogDescription>Only do this once the money has arrived. The status changes straight away.</AlertDialogDescription>
          </AlertDialogHeader>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg border bg-muted/30 px-3.5 py-3 text-[13px]">
            <dt className="text-muted-foreground">Customer</dt>
            <dd className="truncate text-right font-medium">{customerName || customerEmail}</dd>
            <dt className="text-muted-foreground">Recorded</dt>
            <dd className="text-right">{pendingPaidPayment ? when(pendingPaidPayment.createdAt) : "No date"}</dd>
            <dt className="text-muted-foreground">Amount</dt>
            <dd className="text-right font-medium">
              <Num>{formatMoney(pendingPaidPayment?.amountPaid ?? 0, pendingPaidPayment?.currency)}</Num>
            </dd>
          </dl>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                if (pendingPaidPayment) handleMarkAsPaid(pendingPaidPayment);
                setMarkPaidConfirmOpen(false);
              }}
              disabled={saving || paidCountdown > 0}
              className="min-w-[140px]"
            >
              {saving ? (
                <Loader2 className="animate-spin" />
              ) : paidCountdown > 0 ? (
                <Num>Mark as paid ({paidCountdown}s)</Num>
              ) : (
                "Mark as paid"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent className="sm:max-w-[420px]">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this payment?</AlertDialogTitle>
            <AlertDialogDescription>It is removed from {name}&apos;s history for good. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {pendingDelete && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg border bg-muted/30 px-3.5 py-3 text-[13px]">
              <dt className="text-muted-foreground">Recorded</dt>
              <dd className="text-right">{when(pendingDelete.createdAt)}</dd>
              <dt className="text-muted-foreground">Status</dt>
              <dd className="text-right">{statusLabel[pendingDelete.status] ?? pendingDelete.status}</dd>
              <dt className="text-muted-foreground">Amount</dt>
              <dd className="text-right font-medium">
                <Num>{formatMoney(pendingDelete.amountPaid, pendingDelete.currency)}</Num>
              </dd>
            </dl>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                if (pendingDeleteId) handleDeletePayment(pendingDeleteId);
                setDeleteConfirmOpen(false);
              }}
              disabled={saving || deleteCountdown > 0}
              className="min-w-[140px] bg-bad text-white hover:bg-bad/90"
            >
              {saving ? (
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

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>{editingPayment ? "Edit payment" : "Record a payment"}</DialogTitle>
            <DialogDescription>
              {editingPayment ? `Recorded ${when(editingPayment.createdAt)} for ${name}.` : `For ${name}.`}
            </DialogDescription>
          </DialogHeader>

          <form
            id="payment-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!saving && formAmount) void handleSavePayment();
            }}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="payment-amount">Amount</Label>
              <div className="relative">
                <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">LKR</span>
                <Input
                  id="payment-amount"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value)}
                  placeholder="0"
                  className="pl-12 tabular-nums"
                  aria-describedby="payment-amount-help"
                  autoFocus
                />
              </div>
              <p id="payment-amount-help" className="text-xs text-muted-foreground">In Sri Lankan rupees.</p>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="payment-status">Status</Label>
              <Select value={formStatus} onValueChange={setFormStatus}>
                <SelectTrigger id="payment-status" className="w-full" aria-describedby="payment-status-help">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="UNPAID">Unpaid</SelectItem>
                  <SelectItem value="PAID">Paid</SelectItem>
                  <SelectItem value="REFUNDED">Refunded</SelectItem>
                </SelectContent>
              </Select>
              <p id="payment-status-help" className="text-xs text-muted-foreground">Choose unpaid if the money has not arrived yet.</p>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="payment-notes">
                Notes <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Textarea
                id="payment-notes"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Bank transfer, ref 4821"
                rows={3}
                className="resize-none"
              />
            </div>
          </form>

          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="payment-form" disabled={saving || !formAmount}>
              {saving && <Loader2 className="animate-spin" />}
              {editingPayment ? "Save changes" : "Record payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
