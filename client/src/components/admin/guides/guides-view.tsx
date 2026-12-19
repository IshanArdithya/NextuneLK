"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Eye, EyeOff, ExternalLink, Loader2, MoreHorizontal, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useToast } from "@/components/ui/use-toast";
import { AppLogo } from "@/components/setup/parts";
import api, { apiError, fieldErrors } from "@/lib/api";
import { adminUrl } from "@/lib/auth";
import { SLUG_PATTERN, slugify, type GuideApp, type GuideDevice, type GuideProblem } from "@/lib/guides";
import { PUBLIC_PAGES_ENABLED } from "@/lib/site";
import { EmptyState, PageHeader, Panel, Parts, Pill } from "../kit";
import { Field, ListEditor } from "./fields";
import { publishGuides, useAdminGuides } from "./use-guides";

type Toast = ReturnType<typeof useToast>["toast"];

/** Tell the admin it's saved, and whether the public pages already show it. */
export async function savedToast(toast: Toast, title: string, live?: boolean) {
  live ??= await publishGuides();
  toast({ title, description: live ? "The setup pages show it now." : "The setup pages will show it within a day." });
}

export default function GuidesView() {
  const { guides, setGuides, error } = useAdminGuides();
  const { toast } = useToast();
  const [deviceDialog, setDeviceDialog] = useState<GuideDevice | "new" | null>(null);
  const [problemsOpen, setProblemsOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{ kind: "device"; item: GuideDevice } | { kind: "app"; item: GuideApp } | null>(null);

  const appCount = guides?.devices.reduce((n, d) => n + d.apps.length, 0) ?? 0;

  const order = async (body: { devices: string[] } | { deviceId: string; apps: string[] }) => {
    try {
      const res = await api.put("/admin/guides/order", body);
      setGuides(res.data.obj);
      await publishGuides();
    } catch (err) {
      toast({ title: "Could not change the order", description: apiError(err), variant: "destructive" });
    }
  };

  const moveDevice = (i: number, by: number) => {
    if (!guides) return;
    const ids = guides.devices.map((d) => d.id);
    [ids[i], ids[i + by]] = [ids[i + by], ids[i]];
    order({ devices: ids });
  };

  const moveApp = (device: GuideDevice, i: number, by: number) => {
    const ids = device.apps.map((a) => a.id);
    [ids[i], ids[i + by]] = [ids[i + by], ids[i]];
    order({ deviceId: device.id, apps: ids });
  };

  const replaceApp = (app: GuideApp) =>
    setGuides((g) => g && { ...g, devices: g.devices.map((d) => (d.id === app.deviceId ? { ...d, apps: d.apps.map((a) => (a.id === app.id ? app : a)) } : d)) });

  const toggleApp = async (app: GuideApp) => {
    const { id, updatedAt, position, ...rest } = app;
    void updatedAt;
    void position;
    try {
      const res = await api.put(`/admin/guides/apps/${id}`, { ...rest, published: !app.published });
      replaceApp(res.data.obj);
      await savedToast(toast, app.published ? `${app.name} is hidden` : `${app.name} is shown`);
    } catch (err) {
      toast({ title: "Could not save", description: apiError(err), variant: "destructive" });
    }
  };

  const toggleDevice = async (device: GuideDevice) => {
    try {
      const res = await api.put(`/admin/guides/devices/${device.id}`, { published: !device.published });
      setGuides((g) => g && { ...g, devices: g.devices.map((d) => (d.id === device.id ? { ...d, ...res.data.obj, apps: d.apps } : d)) });
      await savedToast(toast, device.published ? `${device.name} is hidden` : `${device.name} is shown`);
    } catch (err) {
      toast({ title: "Could not save", description: apiError(err), variant: "destructive" });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Setup guides"
        description={
          guides ? (
            <Parts parts={[`${guides.devices.length} devices`, `${appCount} apps`, "Saving updates the public pages straight away"]} />
          ) : (
            "What customers follow to install an app and connect."
          )
        }
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <a href="/setup" target="_blank" rel="noopener noreferrer">
                <ExternalLink /> View on site
              </a>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setDeviceDialog("new")} disabled={!guides}>
              <Plus /> New device
            </Button>
            <Button size="sm" asChild>
              <Link href={adminUrl("/guides/new")}>
                <Plus /> New app
              </Link>
            </Button>
          </>
        }
      />

      {!PUBLIC_PAGES_ENABLED && (
        <p className="flex items-start gap-2.5 rounded-xl border border-warn/30 bg-warn/8 px-4 py-3 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
          <span>
            The public setup pages are switched off right now, so visitors are sent to the usage page. You can still prepare the guides here; they
            appear once NEXT_PUBLIC_PUBLIC_PAGES is set to true.
          </span>
        </p>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-bad/30 bg-bad/8 px-4 py-3 text-sm text-bad">
          {error}
        </div>
      )}

      {!guides && !error && (
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading setup guides">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-48 rounded-xl" />
          ))}
        </div>
      )}

      {guides && guides.devices.length === 0 && (
        <Panel>
          <EmptyState
            title="No devices yet"
            action={
              <Button size="sm" onClick={() => setDeviceDialog("new")}>
                <Plus /> New device
              </Button>
            }
          >
            Add a device such as Android or Windows, then the apps that work on it.
          </EmptyState>
        </Panel>
      )}

      {guides?.devices.map((device, i) => (
        <section key={device.id} aria-labelledby={`device-${device.id}`} className="min-w-0 overflow-hidden rounded-xl border bg-card">
          <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3 sm:px-5">
            <div className="mr-auto min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id={`device-${device.id}`} className="text-[15px] font-semibold">
                  {device.name}
                </h2>
                {!device.published && <Pill tone="neutral">Hidden</Pill>}
              </div>
              <p className="mt-0.5 text-[13px] text-muted-foreground">
                <Parts parts={[`/setup/${device.slug}`, device.short || "No short line", `${device.apps.length} ${device.apps.length === 1 ? "app" : "apps"}`]} />
              </p>
            </div>
            <div className="flex items-center gap-0.5">
              <Button variant="ghost" size="icon-sm" onClick={() => moveDevice(i, -1)} disabled={i === 0} aria-label={`Move ${device.name} up`}>
                <ArrowUp />
              </Button>
              <Button variant="ghost" size="icon-sm" onClick={() => moveDevice(i, 1)} disabled={i === guides.devices.length - 1} aria-label={`Move ${device.name} down`}>
                <ArrowDown />
              </Button>
              <Button variant="outline" size="sm" asChild className="ml-1">
                <Link href={adminUrl(`/guides/new?device=${device.id}`)}>
                  <Plus /> App
                </Link>
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${device.name}`}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onSelect={() => setDeviceDialog(device)}>
                    <Pencil /> Edit device
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => toggleDevice(device)}>
                    {device.published ? <EyeOff /> : <Eye />} {device.published ? "Hide from site" : "Show on site"}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => setPendingDelete({ kind: "device", item: device })}>
                    <Trash2 /> Delete device
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          {device.apps.length === 0 ? (
            <p className="px-4 py-5 text-sm text-muted-foreground sm:px-5">No apps yet. Add the first app people should install on {device.name}.</p>
          ) : (
            <ul className="divide-y">
              {device.apps.map((app, j) => (
                <li key={app.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <AppLogo src={app.logo} name={app.name} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={adminUrl(`/guides/${app.id}`)} className="font-medium hover:underline">
                        {app.name}
                      </Link>
                      {app.recommended && <Pill tone="brand">Our pick</Pill>}
                      {!app.published && <Pill tone="neutral">Hidden</Pill>}
                    </div>
                    <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                      <Parts
                        parts={[
                          `${app.installSteps.length} install ${app.installSteps.length === 1 ? "step" : "steps"}`,
                          `${app.connectSteps.length} connect ${app.connectSteps.length === 1 ? "step" : "steps"}`,
                          `${app.downloads.length} ${app.downloads.length === 1 ? "download" : "downloads"}`,
                        ]}
                      />
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button variant="ghost" size="icon-sm" className="hidden sm:inline-flex" onClick={() => moveApp(device, j, -1)} disabled={j === 0} aria-label={`Move ${app.name} up`}>
                      <ArrowUp />
                    </Button>
                    <Button variant="ghost" size="icon-sm" className="hidden sm:inline-flex" onClick={() => moveApp(device, j, 1)} disabled={j === device.apps.length - 1} aria-label={`Move ${app.name} down`}>
                      <ArrowDown />
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${app.name} on ${device.name}`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuItem asChild>
                          <Link href={adminUrl(`/guides/${app.id}`)}>
                            <Pencil /> Edit guide
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => toggleApp(app)}>
                          {app.published ? <EyeOff /> : <Eye />} {app.published ? "Hide from site" : "Show on site"}
                        </DropdownMenuItem>
                        {app.published && device.published && (
                          <DropdownMenuItem asChild>
                            <a href={`/setup/${device.slug}/${app.slug}`} target="_blank" rel="noopener noreferrer">
                              <ExternalLink /> View on site
                            </a>
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem className="sm:hidden" disabled={j === 0} onSelect={() => moveApp(device, j, -1)}>
                          <ArrowUp /> Move up
                        </DropdownMenuItem>
                        <DropdownMenuItem className="sm:hidden" disabled={j === device.apps.length - 1} onSelect={() => moveApp(device, j, 1)}>
                          <ArrowDown /> Move down
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => setPendingDelete({ kind: "app", item: app })}>
                          <Trash2 /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      {guides && (
        <Panel
          title="Problems on every guide"
          description="Shown under each guide, after the app's own problems."
          id="shared-problems"
          action={
            <Button variant="outline" size="sm" onClick={() => setProblemsOpen(true)}>
              <Pencil /> Edit
            </Button>
          }
          bodyClassName="px-0 pb-1 sm:px-0"
        >
          {guides.problems.length === 0 ? (
            <p className="px-4 pb-3 text-sm text-muted-foreground sm:px-5">None yet.</p>
          ) : (
            <ul className="divide-y border-t">
              {guides.problems.map((p, i) => (
                <li key={i} className="px-4 py-3 sm:px-5">
                  <p className="text-sm font-medium">{p.problem}</p>
                  <p className="mt-0.5 line-clamp-2 text-[13px] text-muted-foreground">{p.solution}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      <DeviceDialog
        target={deviceDialog}
        onClose={() => setDeviceDialog(null)}
        onSaved={(device) =>
          setGuides(
            (g) =>
              g && {
                ...g,
                devices: g.devices.some((d) => d.id === device.id)
                  ? g.devices.map((d) => (d.id === device.id ? { ...d, ...device, apps: d.apps } : d))
                  : [...g.devices, { ...device, apps: device.apps ?? [] }],
              },
          )
        }
      />

      {guides && (
        <ProblemsDialog
          open={problemsOpen}
          problems={guides.problems}
          onClose={() => setProblemsOpen(false)}
          onSaved={(problems) => setGuides((g) => g && { ...g, problems })}
        />
      )}

      <DeleteDialog
        target={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onDeleted={() => {
          if (!pendingDelete) return;
          setGuides((g) => {
            if (!g) return g;
            if (pendingDelete.kind === "device") return { ...g, devices: g.devices.filter((d) => d.id !== pendingDelete.item.id) };
            return { ...g, devices: g.devices.map((d) => ({ ...d, apps: d.apps.filter((a) => a.id !== pendingDelete.item.id) })) };
          });
        }}
      />
    </div>
  );
}

function DeviceDialog({ target, onClose, onSaved }: { target: GuideDevice | "new" | null; onClose: () => void; onSaved: (d: GuideDevice) => void }) {
  const editing = target && target !== "new" ? target : null;
  const [form, setForm] = useState({ name: "", slug: "", short: "", published: true });
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  const [openedFor, setOpenedFor] = useState<typeof target>(null);
  const { toast } = useToast();

  // Reset the form each time the dialog opens, for the device it opens on.
  if (target !== openedFor) {
    setOpenedFor(target);
    if (target) {
      setForm(editing ? { name: editing.name, slug: editing.slug, short: editing.short, published: editing.published } : { name: "", slug: "", short: "", published: true });
      setSlugTouched(!!editing);
      setErrors({});
    }
  }

  const slugError = form.slug && !SLUG_PATTERN.test(form.slug) ? "Lowercase letters, numbers and single dashes only." : errors.slug?.[0];

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (slugError) return;
    setSaving(true);
    try {
      const res = editing ? await api.put(`/admin/guides/devices/${editing.id}`, form) : await api.post("/admin/guides/devices", form);
      onSaved(res.data.obj);
      onClose();
      await savedToast(toast, editing ? `${form.name} saved` : `${form.name} added`);
    } catch (err) {
      setErrors(fieldErrors(err));
      toast({ title: "Could not save the device", description: apiError(err), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${editing.name}` : "New device"}</DialogTitle>
          <DialogDescription>A device groups the apps that work on it, like Android or Windows.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="flex flex-col gap-4">
          <Field label="Name" htmlFor="device-name" error={errors.name?.[0]}>
            <Input
              id="device-name"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value, slug: slugTouched ? f.slug : slugify(e.target.value) }))}
              placeholder="e.g. Android"
              required
              maxLength={60}
            />
          </Field>
          <Field label="Address" htmlFor="device-slug" help={`Shown as /setup/${form.slug || "…"}. Phones and computers are matched by: android, ios, windows, macos, linux.`} error={slugError}>
            <Input
              id="device-slug"
              value={form.slug}
              onChange={(e) => {
                setSlugTouched(true);
                setForm((f) => ({ ...f, slug: e.target.value.toLowerCase() }));
              }}
              aria-describedby="device-slug-help"
              aria-invalid={!!slugError}
              required
              maxLength={40}
              className="font-mono text-[13px]"
            />
          </Field>
          <Field label="Short line" htmlFor="device-short" help="Optional, e.g. Windows 10 and 11." error={errors.short?.[0]}>
            <Input id="device-short" value={form.short} onChange={(e) => setForm((f) => ({ ...f, short: e.target.value }))} maxLength={120} aria-describedby="device-short-help" />
          </Field>
          <label className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2.5">
            <span>
              <span className="block text-sm font-medium">Show on the site</span>
              <span className="block text-xs text-muted-foreground">Turn off to prepare it without customers seeing it.</span>
            </span>
            <Switch checked={form.published} onCheckedChange={(v) => setForm((f) => ({ ...f, published: v }))} aria-label="Show on the site" />
          </label>
          <DialogFooter className="pt-1">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !form.name.trim() || !form.slug || !!slugError}>
              {saving && <Loader2 className="animate-spin" />}
              {editing ? "Save" : "Add device"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ProblemsDialog({ open, problems, onClose, onSaved }: { open: boolean; problems: GuideProblem[]; onClose: () => void; onSaved: (p: GuideProblem[]) => void }) {
  const [items, setItems] = useState<GuideProblem[]>(problems);
  const [saving, setSaving] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  const { toast } = useToast();

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setItems(problems);
  }

  const valid = items.every((p) => p.problem.trim() && p.solution.trim());

  const save = async () => {
    setSaving(true);
    try {
      const res = await api.put("/admin/guides/problems", { problems: items.map((p) => ({ problem: p.problem.trim(), solution: p.solution.trim() })) });
      onSaved(res.data.obj);
      onClose();
      await savedToast(toast, "Problems saved");
    } catch (err) {
      toast({ title: "Could not save", description: apiError(err), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[600px]">
        <DialogHeader className="border-b px-5 pt-5 pb-4">
          <DialogTitle>Problems on every guide</DialogTitle>
          <DialogDescription>Common problems and how to fix them, whatever the app.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <ListEditor
            items={items}
            onChange={setItems}
            make={() => ({ problem: "", solution: "" })}
            addLabel="Add a problem"
            itemLabel={(i) => `Problem ${i + 1}`}
            empty="No shared problems."
            max={30}
            render={(p, update, i) => (
              <div className="flex flex-col gap-3">
                <Field label="What goes wrong" htmlFor={`shared-problem-${i}`}>
                  <Input id={`shared-problem-${i}`} value={p.problem} onChange={(e) => update({ problem: e.target.value })} maxLength={160} />
                </Field>
                <Field label="How to fix it" htmlFor={`shared-solution-${i}`}>
                  <Textarea id={`shared-solution-${i}`} value={p.solution} onChange={(e) => update({ solution: e.target.value })} rows={3} maxLength={2000} />
                </Field>
              </div>
            )}
          />
        </div>
        <DialogFooter className="border-t px-5 py-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="button" onClick={save} disabled={saving || !valid}>
            {saving && <Loader2 className="animate-spin" />}
            Save problems
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ target, onClose, onDeleted }: { target: { kind: "device"; item: GuideDevice } | { kind: "app"; item: GuideApp } | null; onClose: () => void; onDeleted: () => void }) {
  const [countdown, setCountdown] = useState(3);
  const [busy, setBusy] = useState(false);
  const [shownFor, setShownFor] = useState<typeof target>(null);
  const { toast } = useToast();

  if (target !== shownFor) {
    setShownFor(target);
    if (target) setCountdown(3);
  }

  useEffect(() => {
    if (!target || countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [target, countdown]);

  const remove = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await api.delete(target.kind === "device" ? `/admin/guides/devices/${target.item.id}` : `/admin/guides/apps/${target.item.id}`);
      onDeleted();
      onClose();
      await savedToast(toast, `${target.item.name} deleted`);
    } catch (err) {
      toast({ title: "Could not delete", description: apiError(err), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const apps = target?.kind === "device" ? target.item.apps.length : 0;

  return (
    <AlertDialog open={!!target} onOpenChange={(o) => !o && !busy && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {target?.item.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            {target?.kind === "device"
              ? apps > 0
                ? `Its ${apps} ${apps === 1 ? "guide goes" : "guides go"} too, and the page disappears from the site. This can't be undone. To take it down for now, hide it instead.`
                : "The page disappears from the site. This can't be undone."
              : "The guide disappears from the site. This can't be undone. To take it down for now, hide it instead."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <Button variant="destructive" onClick={remove} disabled={busy || countdown > 0}>
            {busy && <Loader2 className="animate-spin" />}
            {countdown > 0 ? `Delete (${countdown}s)` : "Delete"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

