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
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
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
import { CustomerSearch } from "./customer-search";
import { Loader2, Unlink } from "lucide-react";
import { cn } from "@/lib/utils";
import { Monogram } from "@/components/admin/kit";
import { useToast } from "@/components/ui/use-toast";

interface LinkCustomerModalProps {
  open: boolean;
  client: { clientId: number, email: string, customerName?: string | null, customerEmail?: string | null } | null;
  onClose: () => void;
  onSuccess: () => void;
}

export default function LinkCustomerModal({
  open,
  client,
  onClose,
  onSuccess,
}: LinkCustomerModalProps) {
  const [selectedCustomer, setSelectedCustomer] = useState<{ id?: string, name?: string | null, email?: string | null } | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [loading, setLoading] = useState(false);
  const [unlinkConfirmOpen, setUnlinkConfirmOpen] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const { toast } = useToast();

  React.useEffect(() => {
    if (unlinkConfirmOpen) {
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
  }, [unlinkConfirmOpen]);

  const handleLink = async () => {
    if (!client || (!selectedCustomer && !isNew)) return;

    setLoading(true);
    try {
      const identity = selectedCustomer?.email || selectedCustomer?.name;

      if (!identity) {
        toast({ title: "Choose a customer", description: "Pick a customer, or type a name to add one.", variant: "destructive" });
        setLoading(false);
        return;
      }

      const payload = {
        clientId: client.clientId,
        clientEmail: client.email,
        ...(selectedCustomer?.id ? { customerId: selectedCustomer.id } : { customer: identity }),
      };

      await api.post(`/admin/client/link`, payload);

      toast({
        title: "Customer linked",
        description: `${client.email} now belongs to ${selectedCustomer?.name || identity}.`,
      });
      onSuccess();
      onClose();
    } catch (err) {
      toast({
        title: "Could not link",
        description: apiError(err, "Failed to link customer"),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleUnlink = async () => {
    if (!client) return;
    setLoading(true);
    try {
      await api.post(`/admin/client/unlink`, {
        clientId: client.clientId,
        clientEmail: client.email,
      });

      toast({
        title: "Customer unlinked",
        description: `${client.email} has no customer now.`,
      });
      onSuccess();
      onClose();
    } catch (err) {
      toast({
        title: "Could not unlink",
        description: apiError(err, "Failed to unlink customer"),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const current = client?.customerName || client?.customerEmail;

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="outline-none gap-0 rounded-xl border-border bg-card p-0 sm:max-w-[440px]">
        <DialogHeader className="gap-1 border-b px-5 pb-4 pr-12 pt-5 text-left">
          <DialogTitle className="truncate text-base leading-snug">
            {current ? "Change customer" : "Link to a customer"}
          </DialogTitle>
          <DialogDescription className="text-[13px]">
            Who <span className="font-medium text-foreground">{client?.email}</span> belongs to. Needed to renew it and record payments.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 px-5 py-5">
          {current && (
            <div className="flex items-center gap-3">
              <Monogram name={current} />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">Linked now</p>
                <p className="truncate text-sm font-medium">{current}</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="shrink-0 text-bad hover:bg-bad/10 hover:text-bad"
                onClick={() => { setCountdown(3); setUnlinkConfirmOpen(true); }}
                disabled={loading}
              >
                <Unlink /> Unlink
              </Button>
            </div>
          )}

          <div className={current ? "grid gap-1.5 border-t pt-5" : "grid gap-1.5"}>
            <Label className="text-[13px]">{current ? "New customer" : "Customer"}</Label>
            <CustomerSearch
              onSelect={(customer, isNewCust, name) => {
                if (isNewCust) {
                  setSelectedCustomer({ name });
                  setIsNew(true);
                } else {
                  setSelectedCustomer(customer);
                  setIsNew(false);
                }
              }}
              placeholder="Search by name or email"
            />
            <p className="text-xs text-muted-foreground">
              Type a new name or email to add a customer.
            </p>
          </div>
        </div>

        <DialogFooter className="grid grid-cols-2 gap-2 border-t px-5 py-3 sm:flex sm:justify-end">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleLink} disabled={loading || (!selectedCustomer && !isNew)}>
            {loading && <Loader2 className="animate-spin" />}
            {isNew ? "Add and link" : "Link customer"}
          </Button>
        </DialogFooter>
      </DialogContent>

      <AlertDialog open={unlinkConfirmOpen} onOpenChange={setUnlinkConfirmOpen}>
        <AlertDialogContent className="gap-5 rounded-xl border-border bg-card sm:max-w-[420px]">
          <AlertDialogHeader className="gap-1 text-left">
            <AlertDialogTitle className="text-base">Unlink {current}?</AlertDialogTitle>
            <AlertDialogDescription className="text-[13px]">
              {client?.email} keeps working, but you can&apos;t renew it or record payments for it until you link a customer again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
            <AlertDialogCancel disabled={loading}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleUnlink();
                setUnlinkConfirmOpen(false);
              }}
              disabled={loading || countdown > 0}
              className={cn(buttonVariants({ variant: "destructive" }), "min-w-[120px]")}
            >
              {loading ? (
                <Loader2 className="animate-spin" />
              ) : countdown > 0 ? (
                <span className="tabular-nums">Unlink ({countdown}s)</span>
              ) : (
                "Unlink"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
