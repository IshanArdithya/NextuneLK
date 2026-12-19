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
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Num, Parts, Pill } from "@/components/admin/kit";
import { formatMoney } from "@/lib/admin/clients";
import { useToast } from "@/components/ui/use-toast";
import type { ClientData } from "@/lib/admin/types";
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

interface Preset {
  id: string;
  name: string;
  quotaGB: number;
  days: number;
  amount: number;
  currency: string;
}

interface ResetCycleModalProps {
  open: boolean;
  client: ClientData | null;
  inboundId: number | null;
  onClose: () => void;
  onSuccess: () => void;
}

export default function ResetCycleModal({
  open,
  client,
  inboundId,
  onClose,
  onSuccess,
}: ResetCycleModalProps) {
  const [loading, setLoading] = useState(false);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>("");
  const [useCustom, setUseCustom] = useState(false);
  const [totalGB, setTotalGB] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [startAfterFirstUse, setStartAfterFirstUse] = useState(false);
  const [durationDays, setDurationDays] = useState("");
  const [paid, setPaid] = useState(false);
  const [customAmount, setCustomAmount] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const { toast } = useToast();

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

  useEffect(() => {
    if (open) {
      api
        .get("/admin/presets")
        .then((res) => {
          if (res.data.success) {
            setPresets(res.data.obj);
            if (res.data.obj.length > 0) {
              setSelectedPresetId(res.data.obj[0].id);
              setUseCustom(false);
            } else {
              setUseCustom(true);
            }
          }
        })
        .catch(() => { });
    }
  }, [open]);

  // Start from a clean form each time the dialog opens.
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setPaid(false);
      setTotalGB("");
      setExpiryDate("");
      setStartAfterFirstUse(false);
      setDurationDays("");
      setCustomAmount("");
    }
  }

  const selectedPreset = presets.find((p) => p.id === selectedPresetId);

  const handleSubmit = async () => {
    if (!client || !inboundId) return;

    setLoading(true);
    try {
      let submitData: Record<string, unknown>;

      if (!useCustom && selectedPreset) {
        submitData = {
          email: client.email,
          inboundId,
          totalGB: selectedPreset.quotaGB,
          startAfterFirstUseDays: selectedPreset.days,
          payment: { paid, amountPaid: selectedPreset.amount, presetId: selectedPreset.id },
        };
      } else {
        submitData = {
          email: client.email,
          inboundId,
          totalGB: totalGB ? parseFloat(totalGB) : 0,
          ...(startAfterFirstUse
            ? { startAfterFirstUseDays: parseInt(durationDays) || 0 }
            : { expiryTime: expiryDate ? new Date(expiryDate).getTime() : 0 }),
          payment: { paid, amountPaid: customAmount ? parseFloat(customAmount) : 0 },
        };
      }

      await api.post("/admin/client/reset-cycle", submitData);

      toast({
        title: `${client.email} renewed`,
        description: paid ? "A paid payment was added." : "A payment was added as not paid yet.",
      });
      onClose();
      onSuccess();
    } catch (err) {
      toast({
        title: "Could not renew",
        description: apiError(err, "Failed to renew the client"),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const planMode = presets.length > 0 && !useCustom;
  const newLimit = planMode && selectedPreset ? `${selectedPreset.quotaGB} GB` : parseFloat(totalGB) > 0 ? `${parseFloat(totalGB)} GB` : "Same as now";
  const newEnd = planMode && selectedPreset
    ? `${selectedPreset.days} days from next connection`
    : startAfterFirstUse
      ? `${parseInt(durationDays) || 0} days from next connection`
      : expiryDate
        ? new Date(expiryDate).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
        : "No end date";
  const price = planMode && selectedPreset ? selectedPreset.amount : parseFloat(customAmount) || 0;
  const customer = client?.customerName || client?.customerEmail;

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="outline-none flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-xl border-border bg-card p-0 sm:max-w-[500px]">
        <DialogHeader className="gap-1 border-b px-5 pb-4 pr-12 pt-5 text-left">
          <DialogTitle className="truncate text-base leading-snug">Renew {client?.email ?? "client"}</DialogTitle>
          <DialogDescription className="text-[13px]">
            Data used goes back to zero, the new limit and end date apply, and the client is turned on.
            A payment is added{customer ? <> for <span className="font-medium text-foreground">{customer}</span></> : null}.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 divide-y overflow-y-auto px-5">
          <section className="grid gap-4 py-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">New plan</h3>
              {presets.length > 0 && (
                <div role="radiogroup" aria-label="How to set the plan" className="inline-flex rounded-lg border bg-muted/50 p-0.5">
                  {[
                    { custom: false, label: "Saved plan" },
                    { custom: true, label: "Custom" },
                  ].map((o) => (
                    <button
                      key={o.label}
                      type="button"
                      role="radio"
                      aria-checked={useCustom === o.custom}
                      onClick={() => setUseCustom(o.custom)}
                      className={cn(
                        "h-8 rounded-md px-3 text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                        useCustom === o.custom ? "bg-card font-medium text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {planMode && (
              <>
                <RadioGroup value={selectedPresetId} onValueChange={setSelectedPresetId} aria-label="Saved plan" className="gap-2">
                  {presets.map((preset) => (
                    <Label
                      key={preset.id}
                      htmlFor={`preset-${preset.id}`}
                      className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 font-normal transition-colors hover:bg-muted/40 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent/40"
                    >
                      <RadioGroupItem value={preset.id} id={`preset-${preset.id}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{preset.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          <Parts parts={[`${preset.quotaGB} GB`, `${preset.days} days`]} />
                        </span>
                      </span>
                      <Num className="shrink-0 text-sm font-medium">{formatMoney(preset.amount, preset.currency || "LKR")}</Num>
                    </Label>
                  ))}
                </RadioGroup>
                <p className="text-xs text-muted-foreground">A saved plan&apos;s days start counting from the client&apos;s next connection.</p>
              </>
            )}

            {!planMode && (
              <div className="grid gap-4">
                <div className="grid grid-cols-2 gap-3">
                  <Field id="reset-totalGB" label="Data limit (GB)" hint="Leave empty to keep the current limit.">
                    <Input
                      id="reset-totalGB"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={totalGB}
                      onChange={(e) => setTotalGB(e.target.value)}
                      placeholder="e.g. 100"
                      aria-describedby="reset-totalGB-hint"
                    />
                  </Field>
                  <Field id="reset-amount" label="Price (LKR)" hint="What the customer pays.">
                    <Input
                      id="reset-amount"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={customAmount}
                      onChange={(e) => setCustomAmount(e.target.value)}
                      placeholder="0"
                      aria-describedby="reset-amount-hint"
                    />
                  </Field>
                </div>

                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <Label htmlFor="reset-first-use" className="text-[13px]">Start on next connection</Label>
                    <p id="reset-first-use-hint" className="mt-1 text-xs text-muted-foreground">
                      The days count from the client&apos;s next connection instead of a fixed date.
                    </p>
                  </div>
                  <Switch id="reset-first-use" checked={startAfterFirstUse} onCheckedChange={setStartAfterFirstUse} aria-describedby="reset-first-use-hint" className="mt-0.5" />
                </div>

                {startAfterFirstUse ? (
                  <Field id="reset-durationDays" label="Days" hint="How long the new cycle lasts once it starts.">
                    <Input
                      id="reset-durationDays"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={durationDays}
                      onChange={(e) => setDurationDays(e.target.value)}
                      placeholder="e.g. 30"
                      aria-describedby="reset-durationDays-hint"
                    />
                  </Field>
                ) : (
                  <Field id="reset-expiryDate" label="New end date" hint="Leave empty for no end date.">
                    <Input
                      id="reset-expiryDate"
                      type="datetime-local"
                      value={expiryDate}
                      onChange={(e) => setExpiryDate(e.target.value)}
                      aria-describedby="reset-expiryDate-hint"
                    />
                  </Field>
                )}
              </div>
            )}
          </section>

          <section className="py-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <Label htmlFor="reset-paid" className="text-sm font-semibold">Already paid</Label>
                <p id="reset-paid-hint" className="mt-1 text-xs text-muted-foreground">
                  Turn on if the customer has paid. Otherwise the payment is saved as not paid yet.
                </p>
              </div>
              <Switch id="reset-paid" checked={paid} onCheckedChange={setPaid} aria-describedby="reset-paid-hint" className="mt-0.5" />
            </div>
          </section>
        </div>

        <DialogFooter className="grid grid-cols-2 gap-2 border-t px-5 py-3 sm:flex sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button type="button" onClick={() => { setCountdown(3); setConfirmOpen(true); }} disabled={loading || (planMode && !selectedPreset)}>
            {loading && <Loader2 className="animate-spin" />}
            Review renewal
          </Button>
        </DialogFooter>
      </DialogContent>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="gap-5 rounded-xl border-border bg-card sm:max-w-[440px]">
          <AlertDialogHeader className="gap-1 text-left">
            <AlertDialogTitle className="truncate text-base">Renew {client?.email}?</AlertDialogTitle>
            <AlertDialogDescription className="text-[13px]">
              Data used goes back to zero on the panel straight away. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <dl className="divide-y rounded-lg border text-[13px]">
            {planMode && selectedPreset && <Row label="Plan" value={selectedPreset.name} />}
            <Row label="Data limit" value={newLimit} />
            <Row label="Ends" value={newEnd} />
            <Row
              label="Payment"
              value={
                <span className="inline-flex items-center gap-2">
                  <Num>{formatMoney(price)}</Num>
                  <Pill tone={paid ? "good" : "warn"}>{paid ? "Paid" : "Not paid"}</Pill>
                </span>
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
                <span className="tabular-nums">Renew ({countdown}s)</span>
              ) : (
                "Renew now"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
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

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-3 py-2">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right font-medium">{value}</dd>
    </div>
  );
}
