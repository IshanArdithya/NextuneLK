"use client";

import React, { useState } from "react";
import api, { apiError } from "@/lib/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/use-toast";
import { ArrowRight, Loader2 } from "lucide-react";
import type { ClientData } from "@/lib/admin/types";

interface EditClientModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  inboundId: number | null;
  client: ClientData | null;
}

export default function EditClientModal({
  open,
  onClose,
  onSuccess,
  inboundId,
  client,
}: EditClientModalProps) {
  const [xuiEmail, setXuiEmail] = useState("");
  const [totalGB, setTotalGB] = useState("");
  const [limitIp, setLimitIp] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [flow, setFlow] = useState("");
  const [comment, setComment] = useState("");
  const [startAfterFirstUse, setStartAfterFirstUse] = useState(false);
  const [durationDays, setDurationDays] = useState("");
  const [subId, setSubId] = useState("");
  const [tgId, setTgId] = useState("");
  const [loading, setLoading] = useState(false);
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

  // Fill the form from the client each time a different one comes in.
  const [shown, setShown] = useState<ClientData | null>(null);
  if (client !== shown) {
    setShown(client);
    if (client) {
      setXuiEmail(client.email || "");
      setTotalGB((client.totalGB / (1024 * 1024 * 1024)).toFixed(2));
      setLimitIp(client.limitIp?.toString() || "0");
      setFlow(client.flow || "none");
      setComment(client.comment || "");
      setSubId(client.subId || "");
      setTgId(client.tgId ? String(client.tgId) : "");

      if (client.expiryTime < 0) {
        setStartAfterFirstUse(true);
        setDurationDays(Math.abs(Math.floor(client.expiryTime / (24 * 60 * 60 * 1000))).toString());
        setExpiryDate("");
      } else if (client.expiryTime > 0) {
        setStartAfterFirstUse(false);
        setDurationDays("");
        const d = new Date(client.expiryTime);
        const offset = d.getTimezoneOffset();
        const local = new Date(d.getTime() - offset * 60 * 1000);
        setExpiryDate(local.toISOString().slice(0, 16));
      } else {
        setStartAfterFirstUse(false);
        setDurationDays("");
        setExpiryDate("");
      }
    }
  }

  const gbText = (v: string) => (parseFloat(v) > 0 ? `${parseFloat(v)} GB` : "No limit");
  const limitText = (n: number) => (n > 0 ? String(n) : "No limit");

  const getChanges = () => {
    if (!client) return [];
    const changes: { label: string; old: string; new: string }[] = [];

    if (xuiEmail !== (client.email || "")) {
      changes.push({ label: "Name", old: client.email || "Empty", new: xuiEmail });
    }

    const oldGB = (client.totalGB / (1024 * 1024 * 1024)).toFixed(2);
    if (parseFloat(totalGB).toFixed(2) !== oldGB) {
      changes.push({ label: "Data limit", old: gbText(oldGB), new: gbText(totalGB) });
    }

    if (parseInt(limitIp) !== (client.limitIp || 0)) {
      changes.push({ label: "Devices at once", old: limitText(client.limitIp || 0), new: limitText(parseInt(limitIp) || 0) });
    }

    if (comment !== (client.comment || "")) {
      changes.push({ label: "Comment", old: client.comment || "None", new: comment || "None" });
    }

    const currentFlow = flow === "none" ? "" : flow;
    const oldFlow = client.flow || "";
    if (currentFlow !== oldFlow) {
      changes.push({ label: "Flow", old: oldFlow || "None", new: currentFlow || "None" });
    }

    if (expiryChanged()) {
      changes.push({ label: "Ends", old: describeExpiry(client.expiryTime), new: describeExpiry(newExpiry()) });
    }

    if (subId !== (client.subId || "")) {
      changes.push({ label: "Sub ID", old: client.subId || "None", new: subId || "None" });
    }

    if ((parseInt(tgId) || 0) !== (client.tgId || 0)) {
      changes.push({ label: "Telegram ID", old: String(client.tgId || 0), new: String(parseInt(tgId) || 0) });
    }

    return changes;
  };

  const dayMs = 24 * 60 * 60 * 1000;

  // The expiry as the panel stores it: negative = days after first use.
  const newExpiry = () =>
    startAfterFirstUse
      ? -(parseInt(durationDays) || 0) * dayMs
      : expiryDate
        ? new Date(expiryDate).getTime()
        : 0;

  const expiryChanged = () => {
    if (!client) return false;
    const before = client.expiryTime || 0;
    const after = newExpiry();
    // datetime-local drops seconds, so compare fixed dates to the minute
    if (before > 0 && after > 0) return Math.floor(before / 60000) !== Math.floor(after / 60000);
    return before !== after;
  };

  const describeExpiry = (ms: number) =>
    ms < 0 ? `${Math.round(-ms / dayMs)} days from first connection` : ms > 0 ? new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "No end date";

  // Only the fields that differ, so the panel keeps everything else as is.
  const buildPayload = () => {
    if (!client) return {};
    const payload: Record<string, unknown> = { email: client.email };
    if (xuiEmail.trim() !== (client.email || "")) payload.newEmail = xuiEmail.trim();
    if (parseFloat(totalGB).toFixed(2) !== (client.totalGB / (1024 * 1024 * 1024)).toFixed(2)) payload.totalGB = parseFloat(totalGB) || 0;
    if ((parseInt(limitIp) || 0) !== (client.limitIp || 0)) payload.limitIp = parseInt(limitIp) || 0;
    if (comment !== (client.comment || "")) payload.comment = comment;
    const currentFlow = flow === "none" ? "" : flow;
    if (currentFlow !== (client.flow || "")) payload.flow = currentFlow;
    if (subId !== (client.subId || "")) payload.subId = subId;
    if ((parseInt(tgId) || 0) !== (client.tgId || 0)) payload.tgId = parseInt(tgId) || 0;
    if (expiryChanged()) {
      if (startAfterFirstUse) payload.startAfterFirstUseDays = parseInt(durationDays) || 0;
      else payload.expiryTime = newExpiry();
    }

    return payload;
  };

  const handleSaveClick = (e: React.FormEvent) => {
    e.preventDefault();
    const changes = getChanges();
    if (changes.length === 0) {
      toast({ title: "Nothing to save", description: "You haven't changed anything yet." });
      return;
    }
    setCountdown(3);
    setConfirmOpen(true);
  };

  const handleSubmit = async () => {
    if (!inboundId || !client) return;

    setLoading(true);
    try {
      await api.put("/admin/client/update", buildPayload());

      toast({
        title: "Changes saved",
        description: `${xuiEmail} is updated on the panel.`,
      });
      onSuccess();
      onClose();
    } catch (err) {
      toast({
        title: "Could not save",
        description: apiError(err, "Failed to update client"),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const changes = confirmOpen ? getChanges() : [];

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="outline-none flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-xl border-border bg-card p-0 sm:max-w-[500px]">
        <DialogHeader className="gap-1 border-b px-5 pb-4 pr-12 pt-5 text-left">
          <DialogTitle className="truncate text-base leading-snug">Edit {client?.email ?? "client"}</DialogTitle>
          <DialogDescription className="text-[13px]">
            Only what you change is sent to the panel. You review it before saving.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 divide-y overflow-y-auto px-5">
          <Section title="Client">
            <Field id="edit-xuiEmail" label="Name" hint="Their private usage link keeps working after a rename. No spaces or slashes.">
              <Input
                id="edit-xuiEmail"
                value={xuiEmail}
                onChange={(e) => setXuiEmail(e.target.value)}
                placeholder="e.g. chamara-phone"
                autoComplete="off"
                required
                aria-describedby="edit-xuiEmail-hint"
              />
            </Field>
          </Section>

          <Section title="Limits">
            <div className="grid grid-cols-2 gap-3">
              <Field id="edit-totalGB" label="Data limit (GB)" hint="0 for no limit.">
                <Input
                  id="edit-totalGB"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={totalGB}
                  onChange={(e) => setTotalGB(e.target.value)}
                  aria-describedby="edit-totalGB-hint"
                />
              </Field>
              <Field id="edit-limitIp" label="Devices at once" hint="0 for no limit.">
                <Input
                  id="edit-limitIp"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={limitIp}
                  onChange={(e) => setLimitIp(e.target.value)}
                  aria-describedby="edit-limitIp-hint"
                />
              </Field>
            </div>

            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <Label htmlFor="edit-first-use" className="text-[13px]">Start on first connection</Label>
                <p id="edit-first-use-hint" className="mt-1 text-xs text-muted-foreground">
                  The days count from the client&apos;s first connection instead of a fixed date.
                </p>
              </div>
              <Switch id="edit-first-use" checked={startAfterFirstUse} onCheckedChange={setStartAfterFirstUse} aria-describedby="edit-first-use-hint" className="mt-0.5" />
            </div>

            {startAfterFirstUse ? (
              <Field id="edit-durationDays" label="Days" hint="How long the plan lasts once it starts.">
                <Input
                  id="edit-durationDays"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={durationDays}
                  onChange={(e) => setDurationDays(e.target.value)}
                  placeholder="e.g. 30"
                  aria-describedby="edit-durationDays-hint"
                />
              </Field>
            ) : (
              <Field id="edit-expiryDate" label="End date" hint="Leave empty for no end date.">
                <Input
                  id="edit-expiryDate"
                  type="datetime-local"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  aria-describedby="edit-expiryDate-hint"
                />
              </Field>
            )}
          </Section>

          <Section title="Extra">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="edit-flow" label="Flow" hint="For VLESS only. Leave as none if unsure.">
                <Select value={flow} onValueChange={setFlow}>
                  <SelectTrigger id="edit-flow" className="w-full overflow-hidden" aria-describedby="edit-flow-hint">
                    <SelectValue placeholder="None" className="truncate" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    <SelectItem value="xtls-rprx-vision">xtls-rprx-vision</SelectItem>
                    <SelectItem value="xtls-rprx-vision-udp443">xtls-rprx-vision-udp443</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field id="edit-comment" label="Comment" hint="Only you see this.">
                <Input
                  id="edit-comment"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="e.g. Office laptop"
                  aria-describedby="edit-comment-hint"
                />
              </Field>
            </div>
          </Section>
        </div>

        <DialogFooter className="grid grid-cols-2 gap-2 border-t px-5 py-3 sm:flex sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button type="button" onClick={handleSaveClick} disabled={loading}>
            {loading && <Loader2 className="animate-spin" />}
            Review changes
          </Button>
        </DialogFooter>
      </DialogContent>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="gap-5 rounded-xl border-border bg-card sm:max-w-[440px]">
          <AlertDialogHeader className="gap-1 text-left">
            <AlertDialogTitle className="text-base">
              Save {changes.length === 1 ? "1 change" : `${changes.length} changes`}?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-[13px]">
              They apply to {client?.email} on the panel straight away.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <ul className="max-h-[260px] divide-y overflow-y-auto rounded-lg border text-[13px]">
            {changes.map((change) => (
              <li key={change.label} className="grid gap-0.5 px-3 py-2">
                <span className="text-xs text-muted-foreground">{change.label}</span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-muted-foreground line-through decoration-muted-foreground/50">{change.old}</span>
                  <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-label="to" />
                  <span className="font-medium">{change.new}</span>
                </span>
              </li>
            ))}
          </ul>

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
                <span className="tabular-nums">Save ({countdown}s)</span>
              ) : (
                "Save changes"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 py-5">
      <h3 className="text-sm font-semibold">{title}</h3>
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
