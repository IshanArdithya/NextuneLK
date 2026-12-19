"use client";

import React, { useState, useEffect } from "react";
import api, { apiError } from "@/lib/api";
import {
  Plus,
  Trash2,
  Pencil,
  Loader2,
  MoreHorizontal,
  Power,
  Package,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/use-toast";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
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
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/admin/clients";
import { EmptyState, Num, PageHeader, Parts, Pill } from "@/components/admin/kit";

interface Preset {
  id: string;
  name: string;
  quotaGB: number;
  days: number;
  amount: number;
  currency: string;
  isActive: boolean;
  createdAt: string;
}

function dataText(p: Preset) {
  return p.quotaGB === 0 ? "No limit" : `${p.quotaGB} GB`;
}

function daysText(p: Preset) {
  return p.days === 1 ? "1 day" : `${p.days} days`;
}

export default function PresetsPage() {
  const [presets, setPresets] = useState<Preset[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPreset, setEditingPreset] = useState<Preset | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Preset | null>(null);
  const [deleteCountdown, setDeleteCountdown] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);
  const { toast } = useToast();

  const [formName, setFormName] = useState("");
  const [formQuotaGB, setFormQuotaGB] = useState("");
  const [formDays, setFormDays] = useState("");
  const [formAmount, setFormAmount] = useState("");

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (deleteConfirmOpen && deleteCountdown > 0) {
      timer = setInterval(() => {
        setDeleteCountdown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [deleteConfirmOpen, deleteCountdown]);

  // Bumped after each change to load the list again.
  const [version, setVersion] = useState(0);
  const fetchPresets = () => setVersion((v) => v + 1);

  useEffect(() => {
    let ignore = false;
    api
      .get("/admin/presets/all")
      .then((res) => {
        if (!ignore && res.data.success) setPresets(res.data.obj);
      })
      .catch(() => {
        if (ignore) return;
        toast({
          title: "Could not load plans",
          description: "Try again in a moment.",
          variant: "destructive",
        });
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [version, toast]);

  const handleOpenModal = (preset: Preset | null = null) => {
    if (preset) {
      setEditingPreset(preset);
      setFormName(preset.name);
      setFormQuotaGB(preset.quotaGB.toString());
      setFormDays(preset.days.toString());
      setFormAmount(preset.amount.toString());
    } else {
      setEditingPreset(null);
      setFormName("");
      setFormQuotaGB("");
      setFormDays("");
      setFormAmount("");
    }
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const data = {
        name: formName,
        quotaGB: parseFloat(formQuotaGB) || 0,
        days: parseInt(formDays) || 0,
        amount: parseFloat(formAmount) || 0,
      };

      if (editingPreset) {
        await api.put(`/admin/presets/${editingPreset.id}`, data);
        toast({ title: "Plan saved", description: `${formName} is updated.` });
      } else {
        await api.post("/admin/presets", data);
        toast({ title: "Plan added", description: `${formName} is ready to use.` });
      }
      setIsModalOpen(false);
      fetchPresets();
    } catch (err) {
      toast({
        title: "Could not save the plan",
        description: apiError(err, "Failed to save preset"),
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (preset: Preset) => {
    try {
      setPresets(presets.map(p => p.id === preset.id ? { ...p, isActive: !p.isActive } : p));

      await api.put(`/admin/presets/${preset.id}`, {
        isActive: !preset.isActive,
      });
      toast({
        description: !preset.isActive ? `${preset.name} is turned on.` : `${preset.name} is turned off.`,
      });
    } catch {
      fetchPresets();
      toast({
        title: "Could not change the plan",
        description: "Try again in a moment.",
        variant: "destructive",
      });
    }
  };

  const initiateDelete = (preset: Preset) => {
    setPendingDelete(preset);
    setDeleteCountdown(3);
    setDeleteConfirmOpen(true);
  };

  const executeDelete = async () => {
    if (!pendingDelete) return;
    setIsDeleting(true);
    try {
      await api.delete(`/admin/presets/${pendingDelete.id}`);
      toast({ title: "Plan deleted", description: `${pendingDelete.name} is gone.` });
      setDeleteConfirmOpen(false);
      fetchPresets();
    } catch (err) {
      toast({
        title: "Could not delete the plan",
        description: apiError(err, "Failed to delete preset"),
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const active = presets.filter((p) => p.isActive).length;

  const rowMenu = (preset: Preset) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${preset.name}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onSelect={() => handleOpenModal(preset)}>
          <Pencil /> Edit
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => handleToggleActive(preset)}>
          <Power /> {preset.isActive ? "Turn off" : "Turn on"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => initiateDelete(preset)}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Plans"
        description={
          loading
            ? "Loading plans…"
            : presets.length === 0
            ? "Ready-made plans to pick when adding or renewing a client"
            : <Parts parts={[`${presets.length} ${presets.length === 1 ? "plan" : "plans"}`, `${active} turned on`]} />
        }
        actions={
          <Button size="sm" onClick={() => handleOpenModal()}>
            <Plus /> New plan
          </Button>
        }
      />

      <section aria-label="Plan list" className="min-w-0 overflow-hidden rounded-xl border bg-card">
        {loading ? (
          <div className="divide-y">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="flex items-center gap-4 px-4 py-3.5">
                <Skeleton className="h-3.5 w-40" />
                <Skeleton className="ml-auto h-3 w-20" />
                <Skeleton className="h-5 w-16" />
              </div>
            ))}
          </div>
        ) : presets.length === 0 ? (
          <EmptyState
            icon={<Package />}
            title="No plans yet"
            action={
              <Button size="sm" onClick={() => handleOpenModal()}>
                <Plus /> New plan
              </Button>
            }
          >
            A plan saves a data amount, a length and a price, so adding a client takes one pick.
          </EmptyState>
        ) : (
          <>
            <table className="hidden w-full text-sm md:table">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <th scope="col" className="px-4 py-2 font-medium">Plan</th>
                  <th scope="col" className="w-[130px] px-3 py-2 text-right font-medium">Data</th>
                  <th scope="col" className="w-[130px] px-3 py-2 text-right font-medium">Length</th>
                  <th scope="col" className="w-[150px] px-3 py-2 text-right font-medium">Price</th>
                  <th scope="col" className="w-[140px] py-2 pl-6 pr-3 font-medium">State</th>
                  <th scope="col" className="w-12 py-2 pr-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {presets.map((preset) => (
                  <tr key={preset.id} className="transition-colors hover:bg-muted/40">
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => handleOpenModal(preset)}
                        className={cn("text-left font-medium outline-none hover:underline focus-visible:underline", !preset.isActive && "text-muted-foreground")}
                      >
                        {preset.name}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <Num>{dataText(preset)}</Num>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <Num>{daysText(preset)}</Num>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium">
                      <Num>{formatMoney(preset.amount, preset.currency || "LKR")}</Num>
                    </td>
                    <td className="py-2.5 pl-6 pr-3">
                      <Pill tone={preset.isActive ? "good" : "neutral"}>{preset.isActive ? "On" : "Off"}</Pill>
                    </td>
                    <td className="py-2.5 pr-3 text-right">{rowMenu(preset)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <ul className="divide-y md:hidden">
              {presets.map((preset) => (
                <li key={preset.id} className="flex items-center gap-2 pr-2">
                  <button type="button" onClick={() => handleOpenModal(preset)} className="min-w-0 flex-1 py-3 pl-4 text-left">
                    <span className="flex items-center justify-between gap-2">
                      <span className={cn("truncate font-medium", !preset.isActive && "text-muted-foreground")}>{preset.name}</span>
                      <Num className="shrink-0 text-sm font-medium">{formatMoney(preset.amount, preset.currency || "LKR")}</Num>
                    </span>
                    <span className="mt-1 flex items-center justify-between gap-2">
                      <Parts className="truncate text-xs text-muted-foreground" parts={[dataText(preset), daysText(preset)]} />
                      <Pill tone={preset.isActive ? "good" : "neutral"} className="h-5 shrink-0 px-1.5 text-[11px]">{preset.isActive ? "On" : "Off"}</Pill>
                    </span>
                  </button>
                  {rowMenu(preset)}
                </li>
              ))}
            </ul>
            <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
              Plans that are on can be picked when adding or renewing a client. Turn one off to hide it without deleting it.
            </p>
          </>
        )}
      </section>

      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>{editingPreset ? "Edit plan" : "New plan"}</DialogTitle>
            <DialogDescription>
              {editingPreset ? "Changes apply to clients you add or renew from now on." : "Pick it when adding or renewing a client to fill in these values."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="plan-name">Name</Label>
              <Input
                id="plan-name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Standard 30 GB"
                autoComplete="off"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="plan-quota">Data</Label>
                <div className="relative">
                  <Input
                    id="plan-quota"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    value={formQuotaGB}
                    onChange={(e) => setFormQuotaGB(e.target.value)}
                    placeholder="30"
                    className="pr-10 tabular-nums"
                    aria-describedby="plan-quota-help"
                    required
                  />
                  <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">GB</span>
                </div>
                <p id="plan-quota-help" className="text-xs text-muted-foreground">0 means no data limit.</p>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="plan-days">Length</Label>
                <div className="relative">
                  <Input
                    id="plan-days"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={formDays}
                    onChange={(e) => setFormDays(e.target.value)}
                    placeholder="30"
                    className="pr-12 tabular-nums"
                    aria-describedby="plan-days-help"
                    required
                  />
                  <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">days</span>
                </div>
                <p id="plan-days-help" className="text-xs text-muted-foreground">Counted from first use.</p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="plan-amount">Price</Label>
              <div className="relative">
                <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">LKR</span>
                <Input
                  id="plan-amount"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value)}
                  placeholder="1500"
                  className="pl-12 tabular-nums"
                  aria-describedby="plan-amount-help"
                  required
                />
              </div>
              <p id="plan-amount-help" className="text-xs text-muted-foreground">Recorded as the amount paid when you use this plan.</p>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="animate-spin" />}
                {editingPreset ? "Save changes" : "Add plan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent className="sm:max-w-[420px]">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {pendingDelete?.name ?? "this plan"}?</AlertDialogTitle>
            <AlertDialogDescription>
              It can no longer be picked. Clients and past payments are kept. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {pendingDelete && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg border bg-muted/30 px-3.5 py-3 text-[13px]">
              <dt className="text-muted-foreground">Data</dt>
              <dd className="text-right"><Num>{dataText(pendingDelete)}</Num></dd>
              <dt className="text-muted-foreground">Length</dt>
              <dd className="text-right"><Num>{daysText(pendingDelete)}</Num></dd>
              <dt className="text-muted-foreground">Price</dt>
              <dd className="text-right font-medium"><Num>{formatMoney(pendingDelete.amount, pendingDelete.currency || "LKR")}</Num></dd>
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
                "Delete plan"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
