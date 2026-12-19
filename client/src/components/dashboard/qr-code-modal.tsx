"use client";

import React from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Copy, Check, ExternalLink, Loader2 } from "lucide-react";
import api, { apiError } from "@/lib/api";
import { useToast } from "@/components/ui/use-toast";
import type { ClientData } from "@/lib/admin/types";

interface QRCodeModalProps {
  open: boolean;
  client: ClientData | null;
  inboundRemark: string;
  inboundProtocol: string;
  inboundPort: number;
  streamSettings: unknown;
  onClose: () => void;
}

function CopyableLink({
  label,
  link,
  showQR = true,
}: {
  label: string;
  link: string;
  showQR?: boolean;
}) {
  const [copied, setCopied] = React.useState(false);
  const { toast } = useToast();

  const handleCopy = async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    toast({ title: "Link copied" });
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section className="grid gap-3 py-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="min-w-0 truncate text-sm font-semibold">{label}</h3>
        <Button variant="outline" size="sm" onClick={handleCopy} aria-label={`Copy ${label}`} className="shrink-0">
          {copied ? <Check className="text-good" /> : <Copy />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>

      {showQR && (
        <button
          type="button"
          onClick={handleCopy}
          title="Copy link"
          aria-label={`QR code for ${label}. Select to copy the link.`}
          className="mx-auto grid place-items-center rounded-lg border bg-white p-3 transition-colors hover:border-ring focus-visible:outline-2 focus-visible:outline-ring"
        >
          {/* The code stays black on white in both themes so every camera reads it. */}
          <QRCodeSVG value={link} size={196} level="M" bgColor="#ffffff" fgColor="#000000" />
        </button>
      )}

      <p className="break-all rounded-md border bg-muted/40 px-3 py-2 font-mono text-xs leading-relaxed text-muted-foreground">
        {link}
      </p>
    </section>
  );
}

export default function QRCodeModal({
  open,
  client,
  inboundRemark,
  onClose,
}: QRCodeModalProps) {
  const [loaded, setLoaded] = React.useState<{ email: string; links?: string[]; error?: string } | null>(null);
  const email = client?.email;

  React.useEffect(() => {
    if (!open || !email) return;
    let cancelled = false;
    api
      .get("/admin/client/links", { params: { email } })
      .then((res) => !cancelled && setLoaded({ email, links: Array.isArray(res.data.obj) ? res.data.obj : [] }))
      .catch((err) => !cancelled && setLoaded({ email, error: apiError(err, "Could not load the client's links.") }));

    return () => {
      cancelled = true;
      setLoaded(null);
    };
  }, [open, email]);

  const current = loaded?.email === email ? loaded : null;
  const links = current?.links ?? null;
  const error = current?.error ?? null;

  if (!client) return null;

  const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
  // The subscription id, not the name: the link can't be guessed from a name,
  // and it keeps working when the client is renamed.
  const usageLink = `${baseUrl}/usage?u=${encodeURIComponent(client.subId || client.email)}`;
  const protocolOf = (link: string) => link.split("://")[0]?.toUpperCase() || "Link";

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="outline-none flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-xl border-border bg-card p-0 sm:max-w-[460px]">
        <DialogHeader className="gap-1 border-b px-5 pb-4 pr-12 pt-5 text-left">
          <DialogTitle className="truncate text-base leading-snug">Links for {client.email}</DialogTitle>
          <DialogDescription className="text-[13px]">
            Scan the code in the VPN app, or copy the link and send it.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 divide-y overflow-y-auto px-5">
          {error ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium">Could not load the links</p>
              <p className="mt-1 text-[13px] text-bad">{error}</p>
            </div>
          ) : links === null ? (
            <div className="flex items-center justify-center gap-2 py-14 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Loading links
            </div>
          ) : (
            <>
              {links.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-sm font-medium">No connection links</p>
                  <p className="mx-auto mt-1 max-w-xs text-[13px] text-muted-foreground">
                    The panel returned no links for this client. Check the inbound&apos;s settings in 3x-ui.
                  </p>
                </div>
              ) : (
                links.map((link, i) => (
                  <CopyableLink
                    key={link}
                    label={links.length > 1 ? `${protocolOf(link)} link ${i + 1}` : `${protocolOf(link)} link${inboundRemark ? ` for ${inboundRemark}` : ""}`}
                    link={link}
                  />
                ))
              )}

              <section className="grid gap-3 py-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold">Usage page</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">A private link for this customer to check their data without signing in. It keeps working if you rename them.</p>
                  </div>
                  <UsageActions link={usageLink} />
                </div>
                <p className="break-all rounded-md border bg-muted/40 px-3 py-2 font-mono text-xs leading-relaxed text-muted-foreground">{usageLink}</p>
              </section>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function UsageActions({ link }: { link: string }) {
  const [copied, setCopied] = React.useState(false);
  const { toast } = useToast();
  const copy = async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    toast({ title: "Link copied" });
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="flex shrink-0 gap-2">
      <Button variant="outline" size="icon-sm" asChild>
        <a href={link} target="_blank" rel="noreferrer" aria-label="Open the usage page">
          <ExternalLink />
        </a>
      </Button>
      <Button variant="outline" size="sm" onClick={copy} aria-label="Copy the usage page link">
        {copied ? <Check className="text-good" /> : <Copy />}
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}
