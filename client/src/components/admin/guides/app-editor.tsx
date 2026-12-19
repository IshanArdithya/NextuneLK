"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ExternalLink, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/components/ui/use-toast";
import api, { apiError, fieldErrors } from "@/lib/api";
import { adminUrl } from "@/lib/auth";
import { SLUG_PATTERN, slugify, type GuideApp, type GuideDownload, type GuideProblem, type GuideStep } from "@/lib/guides";
import { EmptyState, PageHeader, Panel } from "../kit";
import { Field, ImageField, ListEditor } from "./fields";
import { savedToast } from "./guides-view";
import { publishGuides, useAdminGuides } from "./use-guides";

type Draft = Omit<GuideApp, "id" | "position" | "updatedAt">;

const blank = (deviceId: string): Draft => ({
  deviceId,
  slug: "",
  name: "",
  summary: "",
  recommended: false,
  published: true,
  logo: null,
  note: null,
  downloads: [],
  installSteps: [],
  connectSteps: [],
  problems: [],
});

const toDraft = (app: GuideApp): Draft => {
  const { id, position, updatedAt, ...rest } = app;
  void id;
  void position;
  void updatedAt;
  return rest;
};

const newStep = (): GuideStep => ({ title: "", body: "", command: null, image: null });

/** What's wrong with the draft, in plain words, before it is sent. */
function problemsWith(d: Draft): string[] {
  const out: string[] = [];
  if (!d.name.trim()) out.push("Give the app a name.");
  if (!SLUG_PATTERN.test(d.slug)) out.push("The address can only have lowercase letters, numbers and single dashes.");
  if (!d.summary.trim()) out.push("Add a one-line summary.");
  d.downloads.forEach((x, i) => {
    if (!x.label.trim() || !/^https?:\/\/\S+$/.test(x.url.trim())) out.push(`Download ${i + 1} needs a label and a full https:// link.`);
  });
  for (const [list, name] of [
    [d.installSteps, "Install step"],
    [d.connectSteps, "Connect step"],
  ] as const) {
    list.forEach((s, i) => {
      if (!s.title.trim() || !s.body.trim()) out.push(`${name} ${i + 1} needs a title and what to do.`);
    });
  }
  d.problems.forEach((p, i) => {
    if (!p.problem.trim() || !p.solution.trim()) out.push(`Problem ${i + 1} needs both the problem and the fix.`);
  });
  return out;
}

const clean = (d: Draft): Draft => ({
  ...d,
  name: d.name.trim(),
  summary: d.summary.trim(),
  note: d.note?.trim() || null,
  downloads: d.downloads.map((x) => ({ label: x.label.trim(), url: x.url.trim() })),
  installSteps: d.installSteps.map((s) => ({ ...s, title: s.title.trim(), body: s.body.trim(), command: s.command?.trim() || null })),
  connectSteps: d.connectSteps.map((s) => ({ ...s, title: s.title.trim(), body: s.body.trim(), command: s.command?.trim() || null })),
  problems: d.problems.map((p) => ({ problem: p.problem.trim(), solution: p.solution.trim() })),
});

export default function AppEditor({ appId }: { appId: string }) {
  const isNew = appId === "new";
  const { guides, error } = useAdminGuides();
  const params = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();

  const existing = useMemo(() => guides?.devices.flatMap((d) => d.apps).find((a) => a.id === appId) ?? null, [guides, appId]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [original, setOriginal] = useState<string>("");
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [attempted, setAttempted] = useState(false);

  // Start editing once the guides arrive.
  if (guides && !draft) {
    const start = existing ? toDraft(existing) : blank(params.get("device") ?? guides.devices[0]?.id ?? "");
    setDraft(start);
    setOriginal(JSON.stringify(start));
  }

  const dirty = !!draft && JSON.stringify(draft) !== original;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (error) {
    return (
      <div role="alert" className="rounded-xl border border-bad/30 bg-bad/8 px-4 py-3 text-sm text-bad">
        {error}
      </div>
    );
  }

  if (!guides || !draft) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading the guide">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-72 rounded-xl" />
        <Skeleton className="h-48 rounded-xl" />
      </div>
    );
  }

  if (!isNew && !existing) {
    return (
      <Panel>
        <EmptyState
          title="This guide doesn't exist"
          action={
            <Button size="sm" variant="outline" asChild>
              <Link href={adminUrl("/guides")}>Back to setup guides</Link>
            </Button>
          }
        >
          It may have been deleted.
        </EmptyState>
      </Panel>
    );
  }

  if (guides.devices.length === 0) {
    return (
      <Panel>
        <EmptyState
          title="Add a device first"
          action={
            <Button size="sm" asChild>
              <Link href={adminUrl("/guides")}>Go to setup guides</Link>
            </Button>
          }
        >
          Every app belongs to a device, like Android or Windows.
        </EmptyState>
      </Panel>
    );
  }

  const device = guides.devices.find((d) => d.id === draft.deviceId);
  const set = (patch: Partial<Draft>) => setDraft((d) => d && { ...d, ...patch });
  const issues = problemsWith(draft);
  const clash = device?.apps.some((a) => a.slug === draft.slug && a.id !== existing?.id);
  const slugError = draft.slug && !SLUG_PATTERN.test(draft.slug) ? "Lowercase letters, numbers and single dashes only." : clash ? `Another ${device?.name} guide uses this address.` : errors.slug?.[0];

  const save = async () => {
    setAttempted(true);
    if (issues.length || clash) {
      toast({ title: "Check the guide", description: issues[0] ?? slugError ?? undefined, variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const body = clean(draft);
      const res = existing ? await api.put(`/admin/guides/apps/${existing.id}`, body) : await api.post("/admin/guides/apps", body);
      const saved: GuideApp = res.data.obj;
      // Clear the public pages' cache before saying it's saved, so "saved" means live.
      const live = await publishGuides();
      const next = toDraft(saved);
      setDraft(next);
      setOriginal(JSON.stringify(next));
      setErrors({});
      setAttempted(false);
      await savedToast(toast, existing ? `${saved.name} saved` : `${saved.name} added`, live);
      if (!existing) router.replace(adminUrl(`/guides/${saved.id}`));
    } catch (err) {
      setErrors(fieldErrors(err));
      toast({ title: "Could not save the guide", description: apiError(err), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const live = existing && existing.published && device?.published;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href={adminUrl("/guides")} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> Setup guides
        </Link>
        <PageHeader
          className="mt-2"
          title={isNew ? "New app" : `Edit ${existing!.name}`}
          description={device ? `Shown at /setup/${device.slug}/${draft.slug || "…"}` : "Pick a device"}
          actions={
            live && (
              <Button variant="outline" size="sm" asChild>
                <a href={`/setup/${device!.slug}/${existing!.slug}`} target="_blank" rel="noopener noreferrer">
                  <ExternalLink /> View on site
                </a>
              </Button>
            )
          }
        />
      </div>

      <div className="flex items-start gap-8">
      <div className="flex min-w-0 max-w-[820px] flex-1 flex-col gap-5">
        <Panel title="About the app" id="about">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Device" htmlFor="app-device">
              <Select value={draft.deviceId} onValueChange={(v) => set({ deviceId: v })}>
                <SelectTrigger id="app-device" className="w-full">
                  <SelectValue placeholder="Pick a device" />
                </SelectTrigger>
                <SelectContent>
                  {guides.devices.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Name" htmlFor="app-name" error={errors.name?.[0]}>
              <Input
                id="app-name"
                value={draft.name}
                onChange={(e) => set({ name: e.target.value, ...(slugTouched ? {} : { slug: slugify(e.target.value) }) })}
                placeholder="e.g. v2rayNG"
                maxLength={60}
                aria-invalid={attempted && !draft.name.trim()}
              />
            </Field>
            <Field label="Address" htmlFor="app-slug" help={`The last part of /setup/${device?.slug ?? "…"}/…`} error={slugError}>
              <Input
                id="app-slug"
                value={draft.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  set({ slug: e.target.value.toLowerCase() });
                }}
                className="font-mono text-[13px]"
                maxLength={40}
                aria-describedby="app-slug-help"
                aria-invalid={!!slugError}
              />
            </Field>
            <div className="flex flex-col gap-2 sm:pt-6">
              <label className="flex items-center justify-between gap-4">
                <span className="text-sm">
                  <span className="font-medium">Our pick</span>
                  <span className="block text-xs text-muted-foreground">Suggested first. Only one per device.</span>
                </span>
                <Switch checked={draft.recommended} onCheckedChange={(v) => set({ recommended: v })} aria-label="Our pick" />
              </label>
              <label className="flex items-center justify-between gap-4">
                <span className="text-sm">
                  <span className="font-medium">Show on the site</span>
                  <span className="block text-xs text-muted-foreground">Off keeps it as a draft.</span>
                </span>
                <Switch checked={draft.published} onCheckedChange={(v) => set({ published: v })} aria-label="Show on the site" />
              </label>
            </div>
            <div className="sm:col-span-2">
              <Field label="Summary" htmlFor="app-summary" help="One line on what it's good for. Shown in the app list." error={errors.summary?.[0]}>
                <Input
                  id="app-summary"
                  value={draft.summary}
                  onChange={(e) => set({ summary: e.target.value })}
                  maxLength={300}
                  aria-describedby="app-summary-help"
                  aria-invalid={attempted && !draft.summary.trim()}
                />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <ImageField label="Logo" value={draft.logo} onChange={(logo) => set({ logo })} help="A square image works best. Without one, the app's initials are shown." />
            </div>
          </div>
        </Panel>

        <Panel title="Downloads" description="Buttons at the top of the guide. The first one stands out." id="downloads">
          <ListEditor<GuideDownload>
            items={draft.downloads}
            onChange={(downloads) => set({ downloads })}
            make={() => ({ label: "", url: "" })}
            addLabel="Add a download"
            itemLabel={(i) => `Download ${i + 1}`}
            empty="No download buttons."
            max={10}
            render={(d, update, i) => (
              <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <Field label="Button text" htmlFor={`dl-label-${i}`}>
                  <Input id={`dl-label-${i}`} value={d.label} onChange={(e) => update({ label: e.target.value })} placeholder="Get it on Google Play" maxLength={60} />
                </Field>
                <Field label="Link" htmlFor={`dl-url-${i}`}>
                  <Input id={`dl-url-${i}`} type="url" value={d.url} onChange={(e) => update({ url: e.target.value })} placeholder="https://" maxLength={500} />
                </Field>
              </div>
            )}
          />
        </Panel>

        <Panel title="Part 1: install" description="Skip this part by leaving it empty, for apps that come preinstalled." id="install">
          <div className="flex flex-col gap-4">
            <Field label="Before installing" htmlFor="app-note" help="Optional. Anything to know first, shown under the steps.">
              <Textarea id="app-note" value={draft.note ?? ""} onChange={(e) => set({ note: e.target.value })} rows={2} maxLength={500} aria-describedby="app-note-help" />
            </Field>
            <StepList id="install" steps={draft.installSteps} onChange={(installSteps) => set({ installSteps })} />
          </div>
        </Panel>

        <Panel title="Part 2: add the link and connect" description={`Numbering carries on from part 1, so these start at ${draft.installSteps.length + 1}.`} id="connect">
          <StepList id="connect" steps={draft.connectSteps} onChange={(connectSteps) => set({ connectSteps })} start={draft.installSteps.length} />
        </Panel>

        <Panel title="Problems with this app" description="Shown before the problems shared by every guide." id="problems-section">
          <ListEditor<GuideProblem>
            items={draft.problems}
            onChange={(problems) => set({ problems })}
            make={() => ({ problem: "", solution: "" })}
            addLabel="Add a problem"
            itemLabel={(i) => `Problem ${i + 1}`}
            empty="No app-specific problems."
            max={30}
            render={(p, update, i) => (
              <div className="flex flex-col gap-3">
                <Field label="What goes wrong" htmlFor={`problem-${i}`}>
                  <Input id={`problem-${i}`} value={p.problem} onChange={(e) => update({ problem: e.target.value })} maxLength={160} />
                </Field>
                <Field label="How to fix it" htmlFor={`solution-${i}`}>
                  <Textarea id={`solution-${i}`} value={p.solution} onChange={(e) => update({ solution: e.target.value })} rows={3} maxLength={2000} />
                </Field>
              </div>
            )}
          />
        </Panel>
      </div>

      <nav aria-label="Sections" className="sticky top-8 hidden w-56 shrink-0 xl:block">
        <p className="px-2 text-[13px] font-medium text-muted-foreground">On this page</p>
        <ul className="mt-2 flex flex-col gap-0.5 text-sm">
          {[
            ["about", "About the app", draft.name.trim() && draft.summary.trim() && SLUG_PATTERN.test(draft.slug) ? "" : "Needs details"],
            ["downloads", "Downloads", String(draft.downloads.length)],
            ["install", "Part 1: install", String(draft.installSteps.length)],
            ["connect", "Part 2: connect", String(draft.connectSteps.length)],
            ["problems-section", "Problems", String(draft.problems.length)],
          ].map(([target, label, note]) => (
            <li key={target}>
              <a href={`#${target}`} className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-muted">
                <span>{label}</span>
                {note && <span className={note === "Needs details" ? "text-xs text-warn" : "text-xs text-muted-foreground tabular-nums"}>{note}</span>}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      </div>

      <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 max-w-[820px] lg:bottom-4">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card/95 px-4 py-3 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-card/85">
          <p className="mr-auto text-sm text-muted-foreground" aria-live="polite">
            {attempted && issues.length > 0 ? <span className="text-bad">{issues[0]}</span> : dirty ? "Unsaved changes" : existing ? "All changes saved" : "Not saved yet"}
          </p>
          <Button variant="outline" asChild>
            <Link href={adminUrl("/guides")}>{dirty ? "Discard" : "Done"}</Link>
          </Button>
          <Button onClick={save} disabled={saving || (!dirty && !!existing)}>
            {saving && <Loader2 className="animate-spin" />}
            {existing ? "Save" : "Add app"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function StepList({ id, steps, onChange, start = 0 }: { id: string; steps: GuideStep[]; onChange: (s: GuideStep[]) => void; start?: number }) {
  return (
    <ListEditor<GuideStep>
      items={steps}
      onChange={onChange}
      make={newStep}
      addLabel="Add a step"
      itemLabel={(i) => `Step ${start + i + 1}`}
      empty="No steps."
      max={30}
      render={(s, update, i) => <StepFields id={`${id}-${i}`} step={s} update={update} />}
    />
  );
}

// Command and screenshot are rare, so they stay folded away until used.
function StepFields({ id, step, update }: { id: string; step: GuideStep; update: (patch: Partial<GuideStep>) => void }) {
  // Steps are keyed by position, so a moved step's values decide too, not only this state.
  const [openCommand, setShowCommand] = useState(false);
  const [openImage, setShowImage] = useState(false);
  const showCommand = openCommand || step.command !== null;
  const showImage = openImage || step.image !== null;

  return (
    <div className="flex flex-col gap-3">
      <Field label="Title" htmlFor={`${id}-title`}>
        <Input id={`${id}-title`} value={step.title} onChange={(e) => update({ title: e.target.value })} placeholder="e.g. Import your link" maxLength={120} />
      </Field>
      <Field label="What to do" htmlFor={`${id}-body`} help="Plain text. New lines are kept.">
        <Textarea id={`${id}-body`} value={step.body} onChange={(e) => update({ body: e.target.value })} rows={3} maxLength={2000} aria-describedby={`${id}-body-help`} />
      </Field>
      {showCommand && (
        <Field label="Command" htmlFor={`${id}-cmd`} help="Shown with a Copy button, for things to type. Leave empty to remove.">
          <Input id={`${id}-cmd`} value={step.command ?? ""} onChange={(e) => update({ command: e.target.value || null })} className="font-mono text-[13px]" maxLength={500} aria-describedby={`${id}-cmd-help`} autoFocus={openCommand && step.command === null} />
        </Field>
      )}
      {showImage && (
        <ImageField
          label="Screenshot"
          kind="screenshot"
          value={step.image}
          onChange={(image) => {
            update({ image });
            if (!image) setShowImage(false);
          }}
          help="PNG, JPG, WebP or GIF up to 2 MB."
        />
      )}
      {(!showCommand || !showImage) && (
        <div className="flex flex-wrap gap-1">
          {!showCommand && (
            <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setShowCommand(true)}>
              <Plus /> Command
            </Button>
          )}
          {!showImage && (
            <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setShowImage(true)}>
              <Plus /> Screenshot
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
