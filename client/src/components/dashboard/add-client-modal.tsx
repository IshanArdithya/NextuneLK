"use client";

import React, { useState } from "react";
import api, { apiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { CustomerSearch } from "./customer-search";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/use-toast";
import { Loader2 } from "lucide-react";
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
import { Pill } from "@/components/admin/kit";
import { formatMoney } from "@/lib/admin/clients";

interface AddClientModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  /** The inbound picked when the dialog opens. */
  inboundId: number | null;
  /** The protocol of `inboundId`, used when `inbounds` doesn't list it. */
  protocol: string;
  inbounds?: { id: number; remark: string; protocol: string }[];
}

export default function AddClientModal({
  open,
  onClose,
  onSuccess,
  inboundId,
  protocol,
  inbounds = [],
}: AddClientModalProps) {
  const [mainInbound, setMainInbound] = useState<number | null>(inboundId);
  const [extraInbounds, setExtraInbounds] = useState<number[]>([]);
  const [xuiEmail, setXuiEmail] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<{id?: string, name?: string | null, email?: string | null} | null>(null);
  const [isNewCustomer, setIsNewCustomer] = useState(false);
  const [totalGB, setTotalGB] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [limitIp, setLimitIp] = useState("");
  const [amountPaid, setAmountPaid] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("PAID");
  const [flow, setFlow] = useState("");
  const [comment, setComment] = useState("");
  const [startAfterFirstUse, setStartAfterFirstUse] = useState(false);
  const [durationDays, setDurationDays] = useState("");
  const [loading, setLoading] = useState(false);
  const [presets, setPresets] = useState<{ id: string; name: string; quotaGB: number; days: number; amount: number }[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>("none_manual");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const { toast } = useToast();

  // Each time the dialog opens, start from the inbound the caller picked.
  // (Opened from a link before the inbounds load, pick it up once they do.)
  const [seen, setSeen] = useState({ open, inboundId });
  if (seen.open !== open || seen.inboundId !== inboundId) {
    setSeen({ open, inboundId });
    if (open && !seen.open) {
      setMainInbound(inboundId);
      setExtraInbounds([]);
    } else if (open && mainInbound === null) {
      setMainInbound(inboundId);
    }
  }

  const main = inbounds.find((ib) => ib.id === mainInbound);
  const mainProtocol = (main?.protocol ?? (mainInbound === inboundId ? protocol : "")).toLowerCase();
  const otherInbounds = inbounds.filter((ib) => ib.id !== mainInbound);

  const chooseMainInbound = (value: string) => {
    const id = Number(value);
    setMainInbound(id);
    setExtraInbounds((prev) => prev.filter((x) => x !== id));
    // Flow only exists on VLESS.
    if (inbounds.find((ib) => ib.id === id)?.protocol.toLowerCase() !== "vless") setFlow("");
  };

  React.useEffect(() => {
    if (open) {
      api.get("/admin/presets")
        .then((res) => {
          if (res.data.success) {
            setPresets(res.data.obj);
          }
        })
        .catch(() => {});
    }
  }, [open]);

  // Picking a saved plan fills in its data, days and price.
  const choosePreset = (id: string) => {
    setSelectedPresetId(id);
    const p = presets.find((x) => x.id === id);
    if (p) {
      setTotalGB(p.quotaGB.toString());
      setDurationDays(p.days.toString());
      setStartAfterFirstUse(true);
      setAmountPaid(p.amount.toString());
    }
  };

  React.useEffect(() => {
    if (confirmOpen) {
      const timer = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [confirmOpen]);

  const handleClose = () => {
    setXuiEmail("");
    setSelectedCustomer(null);
    setIsNewCustomer(false);
    setTotalGB("");
    setExpiryDate("");
    setLimitIp("");
    setAmountPaid("");
    setFlow("");
    setComment("");
    setStartAfterFirstUse(false);
    setDurationDays("");
    setSelectedPresetId("none_manual");
    setPaymentStatus("PAID");
    setExtraInbounds([]);
    onClose();
  };

  const handleAddClick = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mainInbound) {
      toast({ title: "Choose an inbound", description: "The client needs an inbound to live on.", variant: "destructive" });
      return;
    }
    if (!xuiEmail.trim()) {
      toast({ title: "Name the client", description: "The client needs a name.", variant: "destructive" });
      return;
    }
    if (/\s|\//.test(xuiEmail.trim())) {
      toast({ title: "Check the name", description: "A client name can't contain spaces or slashes.", variant: "destructive" });
      return;
    }
    setCountdown(3);
    setConfirmOpen(true);
  };

  const handleSubmit = async () => {
    if (!mainInbound) return;

    setLoading(true);
    try {
      const typed = selectedCustomer?.name?.trim() ?? "";
      const customer = isNewCustomer
        ? { action: "create", ...(typed.includes("@") ? { email: typed } : { name: typed }) }
        : selectedCustomer?.id
          ? { action: "link", id: selectedCustomer.id }
          : { action: "skip" };

      await api.post("/admin/client/add", {
        email: xuiEmail.trim(),
        inboundIds: [mainInbound, ...extraInbounds.filter((id) => id !== mainInbound)],
        enable: true,
        totalGB: parseFloat(totalGB) || 0,
        expiryTime: !startAfterFirstUse && expiryDate ? new Date(expiryDate).getTime() : 0,
        startAfterFirstUseDays: startAfterFirstUse ? parseInt(durationDays) || 0 : 0,
        limitIp: parseInt(limitIp) || 0,
        flow: flow === "none" ? "" : flow,
        comment,
        customer,
        payment: {
          amountPaid: parseFloat(amountPaid) || 0,
          paid: paymentStatus === "PAID",
          presetId: selectedPresetId !== "none_manual" ? selectedPresetId : "",
        },
      });

      toast({
        title: "Client created",
        description: `${xuiEmail.trim()} is on the panel now.`,
      });

      onSuccess();
      handleClose();
    } catch (err) {
      toast({
        title: "Could not create the client",
        description: apiError(err, "Failed to add client"),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const extraNames = otherInbounds.filter((ib) => extraInbounds.includes(ib.id)).map((ib) => ib.remark);
  const customerText = selectedCustomer?.name || selectedCustomer?.email;
  const endText = startAfterFirstUse
    ? `${parseInt(durationDays) || 0} days from first connection`
    : expiryDate
      ? new Date(expiryDate).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
      : "No end date";

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="outline-none flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-xl border-border bg-card p-0 sm:max-w-[540px]">
        <DialogHeader className="gap-1 border-b px-5 pb-4 pr-12 pt-5 text-left">
          <DialogTitle className="text-base leading-snug">New client</DialogTitle>
          <DialogDescription className="text-[13px]">
            Adds a VPN client to the panel. Pick a customer to record its first payment.
          </DialogDescription>
        </DialogHeader>

        {/* Not a <form>: the customer picker's trigger is a plain button and would submit it. */}
        <div className="min-h-0 flex-1 divide-y overflow-y-auto px-5">
          <Section title="Client">
            {inbounds.length > 0 && (
              <Field id="add-inbound" label="Inbound" hint="The server entry the client connects through.">
                <Select value={mainInbound ? String(mainInbound) : ""} onValueChange={chooseMainInbound}>
                  <SelectTrigger id="add-inbound" className="w-full" aria-describedby="add-inbound-hint">
                    <SelectValue placeholder="Choose an inbound" />
                  </SelectTrigger>
                  <SelectContent>
                    {inbounds.map((ib) => (
                      <SelectItem key={ib.id} value={String(ib.id)}>
                        {ib.remark}
                        <span className="text-muted-foreground">{protocolName(ib.protocol)}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}

            <Field id="xuiEmail" label="Name" hint="Shown on the panel and in the usage page. No spaces or slashes.">
              <Input
                id="xuiEmail"
                value={xuiEmail}
                onChange={(e) => setXuiEmail(e.target.value)}
                placeholder="e.g. chamara-phone"
                autoComplete="off"
                required
                aria-describedby="xuiEmail-hint"
              />
            </Field>

            {otherInbounds.length > 0 && (
              <fieldset className="grid gap-2">
                <legend className="mb-2 text-[13px] font-medium">
                  Also add to <span className="font-normal text-muted-foreground">(optional)</span>
                </legend>
                <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                  {otherInbounds.map((ib) => (
                    <label key={ib.id} className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md text-sm">
                      <Checkbox
                        checked={extraInbounds.includes(ib.id)}
                        onCheckedChange={(checked) =>
                          setExtraInbounds((prev) => checked ? [...prev, ib.id] : prev.filter((id) => id !== ib.id))
                        }
                      />
                      <span className="min-w-0 truncate">{ib.remark}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{protocolName(ib.protocol)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
          </Section>

          <Section title="Plan" description="Pick a saved plan to fill these in, or enter them yourself.">
            <Field id="add-plan" label="Saved plan">
              <Select value={selectedPresetId} onValueChange={choosePreset}>
                <SelectTrigger id="add-plan" className="w-full">
                  <SelectValue placeholder="None, enter by hand" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none_manual">None, enter by hand</SelectItem>
                  {presets.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                      <span className="text-muted-foreground">{p.quotaGB} GB, {p.days} days</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field id="totalGB" label="Data limit (GB)" hint="0 or empty for no limit.">
                <Input
                  id="totalGB"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={totalGB}
                  onChange={(e) => setTotalGB(e.target.value)}
                  placeholder="e.g. 100"
                  aria-describedby="totalGB-hint"
                />
              </Field>
              <Field id="limitIp" label="Devices at once" hint="0 or empty for no limit.">
                <Input
                  id="limitIp"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={limitIp}
                  onChange={(e) => setLimitIp(e.target.value)}
                  placeholder="e.g. 2"
                  aria-describedby="limitIp-hint"
                />
              </Field>
            </div>

            <ToggleRow
              id="add-first-use"
              label="Start on first connection"
              hint="The days count from the client's first connection instead of a fixed date."
              checked={startAfterFirstUse}
              onCheckedChange={setStartAfterFirstUse}
            />

            {startAfterFirstUse ? (
              <Field id="durationDays" label="Days" hint="How long the plan lasts once it starts.">
                <Input
                  id="durationDays"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={durationDays}
                  onChange={(e) => setDurationDays(e.target.value)}
                  placeholder="e.g. 30"
                  aria-describedby="durationDays-hint"
                />
              </Field>
            ) : (
              <Field id="expiryDate" label="End date" hint="Leave empty for no end date.">
                <Input
                  id="expiryDate"
                  type="datetime-local"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  aria-describedby="expiryDate-hint"
                />
              </Field>
            )}
          </Section>

          <Section title="Customer and payment">
            <div className="grid gap-1.5">
              <Label className="text-[13px]">Customer</Label>
              <CustomerSearch
                onSelect={(customer, isNew, name) => {
                  if (isNew) {
                    setSelectedCustomer({ name });
                    setIsNewCustomer(true);
                  } else {
                    setSelectedCustomer(customer);
                    setIsNewCustomer(false);
                  }
                }}
                placeholder="Search or add a customer"
              />
              <p className="text-xs text-muted-foreground">Optional. Without one, no payment is saved and the client can&apos;t be renewed until you link one.</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field id="amountPaid" label="Amount (LKR)">
                <Input
                  id="amountPaid"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  placeholder="0"
                />
              </Field>
              <Field id="add-payment-status" label="Payment">
                <Select value={paymentStatus} onValueChange={setPaymentStatus}>
                  <SelectTrigger id="add-payment-status" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PAID">Paid</SelectItem>
                    <SelectItem value="UNPAID">Not paid yet</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </Section>

          <Section title="Extra">
            <div className={cn("grid gap-3", mainProtocol === "vless" && "sm:grid-cols-2")}>
              {mainProtocol === "vless" && (
                <Field id="flow" label="Flow" hint="For VLESS only. Leave as none if unsure.">
                  <Select value={flow} onValueChange={setFlow}>
                    <SelectTrigger id="flow" className="w-full overflow-hidden" aria-describedby="flow-hint">
                      <SelectValue placeholder="None" className="truncate" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      <SelectItem value="xtls-rprx-vision">xtls-rprx-vision</SelectItem>
                      <SelectItem value="xtls-rprx-vision-udp443">xtls-rprx-vision-udp443</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              )}
              <Field id="comment" label="Comment" hint="Only you see this.">
                <Input
                  id="comment"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="e.g. Office laptop"
                  aria-describedby="comment-hint"
                />
              </Field>
            </div>
          </Section>
        </div>

        <DialogFooter className="grid grid-cols-2 gap-2 border-t px-5 py-3 sm:flex sm:justify-end">
          <Button type="button" variant="outline" onClick={handleClose} disabled={loading}>
            Cancel
          </Button>
          <Button type="button" onClick={handleAddClick} disabled={loading || !mainInbound}>
            {loading && <Loader2 className="animate-spin" />}
            Review and create
          </Button>
        </DialogFooter>
      </DialogContent>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="gap-5 rounded-xl border-border bg-card sm:max-w-[440px]">
          <AlertDialogHeader className="gap-1 text-left">
            <AlertDialogTitle className="text-base">Create {xuiEmail.trim()}?</AlertDialogTitle>
            <AlertDialogDescription className="text-[13px]">
              The client goes live on the panel straight away. Check the details first.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <dl className="divide-y rounded-lg border text-[13px]">
            <Row label="Inbound" value={[main?.remark ?? `#${mainInbound}`, ...extraNames].join(", ")} />
            <Row label="Customer" value={customerText ? `${customerText}${isNewCustomer ? " (new)" : ""}` : "None"} />
            <Row label="Data limit" value={parseFloat(totalGB) > 0 ? `${totalGB} GB` : "No limit"} />
            <Row label="Devices" value={parseInt(limitIp) > 0 ? `${parseInt(limitIp)} at once` : "No limit"} />
            <Row label="Ends" value={endText} />
            <Row
              label="Payment"
              value={
                customerText ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="tabular-nums">{formatMoney(parseFloat(amountPaid) || 0)}</span>
                    <Pill tone={paymentStatus === "PAID" ? "good" : "warn"}>{paymentStatus === "PAID" ? "Paid" : "Not paid"}</Pill>
                  </span>
                ) : (
                  <span className="font-normal text-muted-foreground">Not saved, no customer</span>
                )
              }
            />
          </dl>

          <AlertDialogFooter className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
            <AlertDialogCancel disabled={loading}>Back</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleSubmit();
                setConfirmOpen(false);
              }}
              disabled={loading || countdown > 0}
              className="min-w-[132px]"
            >
              {loading ? (
                <Loader2 className="animate-spin" />
              ) : countdown > 0 ? (
                <span className="tabular-nums">Create ({countdown}s)</span>
              ) : (
                "Create client"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}

function protocolName(p: string) {
  const known: Record<string, string> = { vless: "VLESS", vmess: "VMess", trojan: "Trojan", shadowsocks: "Shadowsocks", wireguard: "WireGuard", hysteria: "Hysteria", hysteria2: "Hysteria2" };
  return known[p.toLowerCase()] ?? p;
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 py-5">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <Label htmlFor={id} className="text-[13px]">{label}</Label>
      {children}
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ToggleRow({ id, label, hint, checked, onCheckedChange }: { id: string; label: string; hint: string; checked: boolean; onCheckedChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <Label htmlFor={id} className="text-[13px]">{label}</Label>
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} aria-describedby={`${id}-hint`} className="mt-0.5" />
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-3 py-2">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right font-medium">{value}</dd>
    </div>
  );
}
