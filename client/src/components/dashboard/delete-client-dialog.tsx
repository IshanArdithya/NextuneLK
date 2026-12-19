"use client";

import React, { useState } from "react";
import api, { apiError } from "@/lib/api";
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
import { Loader2, Trash2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { tidyBytes as tidy } from "@/lib/admin/clients";
import type { ClientData } from "@/lib/admin/types";

interface DeleteClientDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  inboundId: number | null;
  client: (ClientData & { inbounds?: { remark: string }[] }) | null;
}

export default function DeleteClientDialog({
  open,
  onClose,
  onSuccess,
  inboundId,
  client,
}: DeleteClientDialogProps) {
  const [loading, setLoading] = useState(false);
  const [countdown, setCountdown] = useState(5);
  const { toast } = useToast();

  // Restart the 5 second wait each time the dialog opens.
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setCountdown(5);
  }

  React.useEffect(() => {
    if (open) {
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
  }, [open]);

  const handleDelete = async () => {
    if (!inboundId || !client) return;

    setLoading(true);
    try {
      await api.post("/admin/client/delete", { email: client.email });

      toast({
        title: "Client deleted",
        description: `${client.email} is no longer on the panel.`,
      });
      onSuccess();
      onClose();
    } catch (err) {
      toast({
        title: "Could not delete",
        description: apiError(err, "Failed to delete client"),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const inboundNames = client?.inbounds?.map((i) => i.remark) ?? [];
  const customer = client?.customerName || client?.customerEmail || undefined;

  return (
    <AlertDialog open={open} onOpenChange={onClose}>
      <AlertDialogContent className="gap-5 rounded-xl border-border bg-card sm:max-w-[440px]">
        <AlertDialogHeader className="gap-1 text-left">
          <AlertDialogTitle className="truncate text-base">Delete {client?.email}?</AlertDialogTitle>
          <AlertDialogDescription className="text-[13px]">
            The client is removed from every inbound on the panel and loses its VPN access straight away. This can&apos;t be undone.
            {customer ? " The customer and their payments are kept." : null}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <dl className="divide-y rounded-lg border text-[13px]">
          <Row label="Client" value={client?.email} />
          {customer && <Row label="Customer" value={customer} />}
          <Row label={inboundNames.length > 1 ? "Inbounds" : "Inbound"} value={inboundNames.length ? inboundNames.join(", ") : `#${inboundId}`} />
          <Row label="Data used" value={<span className="tabular-nums">{tidy(client?.traffic?.totalUsedFormatted || "0 B")}</span>} />
        </dl>

        <AlertDialogFooter className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <AlertDialogCancel disabled={loading}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              handleDelete();
            }}
            disabled={loading || countdown > 0}
            className={cn(buttonVariants({ variant: "destructive" }), "min-w-[132px]")}
          >
            {loading ? (
              <Loader2 className="animate-spin" />
            ) : countdown > 0 ? (
              <span className="tabular-nums">Delete ({countdown}s)</span>
            ) : (
              <>
                <Trash2 /> Delete client
              </>
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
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
