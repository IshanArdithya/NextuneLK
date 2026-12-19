"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { TriangleAlert } from "lucide-react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface CustomerRef {
  id: string;
  name: string | null;
}

/** What the one-off copy of the old customer links found (GET /admin/client-links/report). */
export interface LinkReport {
  matchedByCredential: number;
  matchedByName: number;
  conflicts: { client: string; customers: CustomerRef[] }[];
  missingClients: { client: string; customer: CustomerRef }[];
  paymentsLinked: number;
  paymentsLeftOnCustomer: number;
  ranAt: string;
}

const dismissKey = (r: LinkReport) => `nextune_link_report_seen:${r.ranAt}`;
const noop = () => () => {};

/**
 * Shown on the Clients page after the move to the new client links, only while
 * the copy left something for a person to decide: a client that matched more
 * than one customer, or a customer whose client is gone from the panel.
 */
export function LinkReportNotice({ onPick }: { onPick: (clientName: string) => void }) {
  const [report, setReport] = useState<LinkReport | null>(null);
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const seenBefore = useSyncExternalStore(
    noop,
    () => (report ? localStorage.getItem(dismissKey(report)) === "1" : false),
    () => true,
  );

  useEffect(() => {
    let ignore = false;
    api
      .get("/admin/client-links/report")
      .then((res) => {
        if (!ignore && res.data.success && res.data.obj) setReport(res.data.obj);
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, []);

  if (!report || dismissed || seenBefore) return null;
  const conflicts = report.conflicts ?? [];
  const missing = report.missingClients ?? [];
  if (conflicts.length === 0 && missing.length === 0) return null;

  const dismiss = () => {
    localStorage.setItem(dismissKey(report), "1");
    setDismissed(true);
    setOpen(false);
  };

  const parts = [
    conflicts.length > 0 && `${conflicts.length} ${conflicts.length === 1 ? "client needs" : "clients need"} a customer picked`,
    missing.length > 0 && `${missing.length} old ${missing.length === 1 ? "link points" : "links point"} to clients no longer on the panel`,
  ].filter(Boolean);

  return (
    <>
      <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warn/30 bg-warn/8 px-4 py-3 text-[13px]">
        <TriangleAlert className="size-4 shrink-0 text-warn" aria-hidden />
        <p className="min-w-0 flex-1">
          <span className="font-medium">Customer links were moved to the new format.</span>{" "}
          <span className="text-muted-foreground">{parts.join(", and ")}.</span>
        </p>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
            Review
          </Button>
          <Button size="sm" variant="ghost" onClick={dismiss}>
            Dismiss
          </Button>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[85dvh] flex-col gap-0 p-0 sm:max-w-[520px]">
          <DialogHeader className="border-b px-5 pb-4 pt-5 text-left">
            <DialogTitle>What the move left for you</DialogTitle>
            <DialogDescription>
              Nothing was deleted. {report.matchedByCredential + report.matchedByName} clients kept their customer, and{" "}
              {report.paymentsLinked} payments were tied to their client.
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 text-[13px]">
            {conflicts.length > 0 && (
              <section aria-labelledby="report-conflicts" className="mb-5">
                <h3 id="report-conflicts" className="font-medium">Pick the right customer</h3>
                <p className="mt-0.5 text-muted-foreground">These clients were linked to more than one customer, so they have none for now.</p>
                <ul className="mt-2 divide-y rounded-lg border">
                  {conflicts.map((c) => (
                    <li key={c.client} className="flex items-center gap-3 px-3 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{c.client}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {c.customers.map((x) => x.name || "Unnamed").join(" or ")}
                        </span>
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setOpen(false);
                          onPick(c.client);
                        }}
                      >
                        Link
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {missing.length > 0 && (
              <section aria-labelledby="report-missing">
                <h3 id="report-missing" className="font-medium">No longer on the panel</h3>
                <p className="mt-0.5 text-muted-foreground">
                  These customers were linked to clients that are gone. Their payments are still on the customer.
                </p>
                <ul className="mt-2 divide-y rounded-lg border">
                  {missing.map((m) => (
                    <li key={`${m.client}-${m.customer.id}`} className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="truncate font-medium">{m.client}</span>
                      <span className="truncate text-muted-foreground">{m.customer.name || "Unnamed"}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {report.paymentsLeftOnCustomer > 0 && (
              <p className="mt-5 text-muted-foreground">
                {report.paymentsLeftOnCustomer} payments belong to customers with more than one client, so they stay on the customer
                without a client.
              </p>
            )}
          </div>

          <DialogFooter className="border-t px-5 py-4">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Close
            </Button>
            <Button onClick={dismiss}>Done, hide this</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
