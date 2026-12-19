"use client";

import React, { useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/use-toast";
import { Loader2 } from "lucide-react";

interface NewCustomerDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export default function NewCustomerDialog({ open, onClose, onCreated }: NewCustomerDialogProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const close = () => {
    setName("");
    setEmail("");
    setNotes("");
    onClose();
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() && !email.trim()) {
      toast({ title: "Name or email needed", description: "Give the customer a name, an email, or both.", variant: "destructive" });
      return;
    }

    setSaving(true);
    try {
      await api.post("/admin/customers", {
        name: name.trim() || null,
        email: email.trim() || null,
        notes: notes.trim() || null,
      });
      toast({ title: "Customer added", description: name.trim() || email.trim() });
      onCreated();
      close();
    } catch (err) {
      toast({ title: "Could not add customer", description: apiError(err, "Failed to create customer"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>New customer</DialogTitle>
          <DialogDescription>A customer is the person who pays. Link clients to them later from the Clients page.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-customer-name">Name</Label>
            <Input id="new-customer-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Kamal Perera" autoComplete="off" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-customer-email">Email</Label>
            <Input id="new-customer-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="customer@example.com" autoComplete="off" aria-describedby="new-customer-email-help" />
            <p id="new-customer-email-help" className="text-xs text-muted-foreground">
              Optional. A name or an email is enough.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-customer-notes">Notes</Label>
            <Textarea id="new-customer-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" rows={3} aria-describedby="new-customer-notes-help" />
            <p id="new-customer-notes-help" className="text-xs text-muted-foreground">
              Only admins can see these.
            </p>
          </div>
          <DialogFooter className="pt-1">
            <Button type="button" variant="outline" onClick={close} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="animate-spin" />}
              Add customer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
