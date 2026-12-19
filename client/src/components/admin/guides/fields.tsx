"use client";

import type React from "react";
import { useId, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Link2, Loader2, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/use-toast";
import api, { apiError } from "@/lib/api";
import { cn } from "@/lib/utils";

const MAX_UPLOAD = 2 * 1024 * 1024;

/** A logo or screenshot: upload a file, or paste a link. */
export function ImageField({ value, onChange, label, help, kind = "logo" }: { value: string | null; onChange: (v: string | null) => void; label: string; help?: string; kind?: "logo" | "screenshot" }) {
  const id = useId();
  const file = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [linking, setLinking] = useState(false);
  const [link, setLink] = useState("");
  const { toast } = useToast();

  const upload = async (f: File) => {
    if (f.size > MAX_UPLOAD) {
      toast({ title: "That image is too big", description: "Use one under 2 MB.", variant: "destructive" });
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", f);
      const res = await api.post("/admin/guides/images", form);
      onChange(res.data.obj.url);
    } catch (err) {
      toast({ title: "Upload failed", description: apiError(err, "PNG, JPG, WebP or GIF, up to 2 MB."), variant: "destructive" });
    } finally {
      setUploading(false);
      if (file.current) file.current.value = "";
    }
  };

  const applyLink = () => {
    const v = link.trim();
    if (!/^(https?:\/\/|\/(?!\/))/.test(v)) {
      toast({ title: "That link won't work", description: "Use a full https:// link, or a path on this site starting with /.", variant: "destructive" });
      return;
    }
    onChange(v);
    setLinking(false);
    setLink("");
  };

  const box = kind === "logo" ? "size-16" : "h-24 w-40";

  return (
    <div className="flex flex-col gap-1.5">
      <span id={`${id}-label`} className="text-sm font-medium">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-3">
        <div className={cn("grid shrink-0 place-items-center overflow-hidden rounded-lg border bg-muted/50", box)}>
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="" className="max-h-full max-w-full object-contain" />
          ) : (
            <ImagePlus className="size-5 text-muted-foreground" aria-hidden />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" aria-labelledby={`${id}-label`} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          <Button type="button" variant="outline" size="sm" onClick={() => file.current?.click()} disabled={uploading}>
            {uploading ? <Loader2 className="animate-spin" /> : <ImagePlus />}
            {value ? "Replace" : "Upload"}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setLinking((v) => !v)}>
            <Link2 /> Use a link
          </Button>
          {value && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)} className="text-muted-foreground hover:text-bad">
              <X /> Remove
            </Button>
          )}
        </div>
      </div>
      {linking && (
        <div className="flex gap-2">
          <Input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), applyLink())}
            placeholder="https://… or /setup/logo.png"
            aria-label={`${label} link`}
            autoFocus
          />
          <Button type="button" size="sm" className="h-9" onClick={applyLink}>
            Use
          </Button>
        </div>
      )}
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
    </div>
  );
}

/** A list of cards the admin can add to, remove from and reorder. */
export function ListEditor<T>({
  items,
  onChange,
  render,
  make,
  addLabel,
  itemLabel,
  empty,
  max,
}: {
  items: T[];
  onChange: (items: T[]) => void;
  render: (item: T, update: (patch: Partial<T>) => void, index: number) => React.ReactNode;
  make: () => T;
  addLabel: string;
  itemLabel: (index: number) => string;
  empty?: string;
  max?: number;
}) {
  const move = (from: number, to: number) => {
    const next = [...items];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-3">
      {items.length === 0 && empty && <p className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground">{empty}</p>}
      {items.map((item, i) => (
        <div key={i} className="rounded-lg border bg-background/40 p-3 sm:p-4">
          <div className="mb-3 flex items-center gap-1">
            <span className="mr-auto text-[13px] font-medium text-muted-foreground">{itemLabel(i)}</span>
            <Button type="button" variant="ghost" size="icon-sm" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Move ${itemLabel(i)} up`}>
              <ArrowUp />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" onClick={() => move(i, i + 1)} disabled={i === items.length - 1} aria-label={`Move ${itemLabel(i)} down`}>
              <ArrowDown />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={`Remove ${itemLabel(i)}`} className="hover:text-bad">
              <Trash2 />
            </Button>
          </div>
          {render(item, (patch) => onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it))), i)}
        </div>
      ))}
      {(max === undefined || items.length < max) && (
        <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => onChange([...items, make()])}>
          <Plus /> {addLabel}
        </Button>
      )}
    </div>
  );
}

/** Label, control and helper text, tied together for screen readers. */
export function Field({ label, help, error, children, htmlFor }: { label: string; help?: string; error?: string; children: React.ReactNode; htmlFor: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-help`} className="text-xs text-bad">
          {error}
        </p>
      ) : (
        help && (
          <p id={`${htmlFor}-help`} className="text-xs text-muted-foreground">
            {help}
          </p>
        )
      )}
    </div>
  );
}
