import type React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ChevronDown } from "lucide-react";
import SiteShell, { PillLink } from "@/components/landing/site-shell";
import { GuidesUnavailable } from "@/components/landing/device-list";
import { AppLogo, Breadcrumbs, CommandLine, RecommendedTag } from "@/components/setup/parts";
import { findGuide, type GuideStep } from "@/lib/guides";
import { getGuides } from "@/lib/guides-server";
import { helpLine, PUBLIC_PAGES_ENABLED } from "@/lib/site";

type Props = { params: Promise<{ os: string; app: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { os, app: appSlug } = await params;
  const guides = await getGuides();
  const { device, app } = guides ? findGuide(guides, os, appSlug) : { device: undefined, app: undefined };
  return {
    title: device && app ? `${app.name} on ${device.name} | NextuneLK setup` : "Set up NextuneLK",
    description: app?.summary,
  };
}

// One part of the guide (install, connect, check) with its numbered steps.
function Part({ n, of, title, steps, start = 1, children }: { n: number; of: number; title: string; steps?: GuideStep[]; start?: number; children?: React.ReactNode }) {
  return (
    <section aria-labelledby={`part-${n}`} className="rounded-3xl bg-white p-6 sm:p-9">
      <p className="font-bold text-sea-deep">
        Part {n} of {of}
      </p>
      <h2 id={`part-${n}`} className="mt-1 text-[clamp(28px,3vw,38px)] leading-tight font-bold tracking-[-0.03em]">
        {title}
      </h2>
      {steps && steps.length > 0 && (
        <ol start={start} className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6">
          {steps.map((step, i) => (
            <li key={i} className="flex gap-4">
              <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink text-[19px] font-bold text-white">
                {start + i}
              </span>
              <div className="min-w-0 flex-1 pt-1.5">
                <h3 className="text-[22px] leading-tight font-bold">{step.title}</h3>
                <p className="mt-1.5 max-w-[620px] text-[18px] whitespace-pre-line">{step.body}</p>
                {step.command && <CommandLine command={step.command} />}
                {step.image && (
                  // Screenshots come from the admin (uploads or other sites), so a plain img.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={step.image}
                    alt={`Screenshot: ${step.title}`}
                    loading="lazy"
                    className="mt-4 max-h-[480px] w-auto max-w-full rounded-2xl border-2 border-foam object-contain"
                  />
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      {children}
    </section>
  );
}

// What you need in hand: shown at the top on phones, in the side column on wide screens.
function BeforeYouStart({ className }: { className: string }) {
  return (
    <div className={`rounded-3xl bg-ink p-6 text-white ${className}`}>
      <h2 className="text-[24px] leading-tight font-bold">Before you start</h2>
      <ul className="mt-3 grid gap-2.5 text-[18px]">
        <li className="flex gap-2.5">
          <Check aria-hidden="true" size={20} className="mt-1 shrink-0 text-sea" />
          <span>
            A NextuneLK plan.
            {PUBLIC_PAGES_ENABLED && (
              <>
                {" "}
                <Link href="/#plans" className="font-bold underline underline-offset-4">
                  See plans
                </Link>
              </>
            )}
          </span>
        </li>
        <li className="flex gap-2.5">
          <Check aria-hidden="true" size={20} className="mt-1 shrink-0 text-sea" />
          <span>Your NextuneLK link, from the message we sent you.</span>
        </li>
      </ul>
    </div>
  );
}

export default async function GuidePage({ params }: Props) {
  const guides = await getGuides();
  if (!guides) {
    return (
      <SiteShell>
        <div className="site-container pt-6 pb-20">
          <GuidesUnavailable />
        </div>
      </SiteShell>
    );
  }

  const { os, app: appSlug } = await params;
  const { device, app } = findGuide(guides, os, appSlug);
  if (!device || !app) notFound();

  const otherApps = device.apps.filter((a) => a.id !== app.id);
  const problems = [...app.problems, ...guides.problems];
  const hasInstall = app.installSteps.length > 0 || !!app.note;
  const parts = hasInstall ? 3 : 2;

  return (
    <SiteShell>
      <div className="site-container pt-6 pb-20">
        <Breadcrumbs items={[{ label: "Setup", href: "/setup" }, { label: device.name, href: `/setup/${device.slug}` }, { label: app.name }]} />

        <header className="flex flex-wrap items-center gap-x-7 gap-y-5">
          <AppLogo src={app.logo} name={app.name} size={84} />
          <div className="min-w-0 flex-[1_1_420px]">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-[clamp(34px,4.6vw,60px)] leading-none font-bold tracking-[-0.04em]">
                {app.name} on {device.name}
              </h1>
              {app.recommended && <RecommendedTag />}
            </div>
            <p className="mt-3 max-w-[680px] text-[20px]">{app.summary}</p>
          </div>
        </header>

        {app.downloads.length > 0 && (
          <div className="mt-6 flex flex-wrap gap-2.5">
            {app.downloads.map((d, i) => (
              <PillLink key={`${d.url}-${i}`} href={d.url} external variant={i === 0 ? "coral" : "white"}>
                {d.label}
              </PillLink>
            ))}
          </div>
        )}

        <div className="mt-10 flex flex-col gap-6 lg:flex-row lg:items-start">
          <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-5">
            <BeforeYouStart className="lg:hidden" />
            {hasInstall && (
              <Part n={1} of={parts} title={`Install ${app.name}`} steps={app.installSteps}>
                {app.note && <p className="mt-6 rounded-2xl bg-foam px-5 py-4 text-[18px] font-semibold whitespace-pre-line">{app.note}</p>}
              </Part>
            )}
            <Part n={parts - 1} of={parts} title="Add your link and connect" steps={app.connectSteps} start={app.installSteps.length + 1} />
            <Part n={parts} of={parts} title="Check it works">
              <p className="mt-4 max-w-[620px] text-[18px]">
                Open Check usage and enter your username. While you&apos;re connected it says you&apos;re online, and you can watch your
                data there all month.
              </p>
              <PillLink href="/usage" variant="ink" className="mt-5">
                Check usage
              </PillLink>
            </Part>

            {problems.length > 0 && (
              <section aria-labelledby="problems" className="rounded-3xl bg-sand p-6 sm:p-9">
                <h2 id="problems" className="text-[clamp(28px,3vw,38px)] leading-tight font-bold tracking-[-0.03em]">
                  If something goes wrong
                </h2>
                <div className="mt-4 border-t-[3px] border-ink">
                  {problems.map((t, i) => (
                    <details key={i} className="group border-b-[3px] border-ink">
                      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-[20px] font-bold [&::-webkit-details-marker]:hidden">
                        {t.problem}
                        <ChevronDown aria-hidden="true" size={22} className="shrink-0 transition-transform group-open:rotate-180" />
                      </summary>
                      <p className="max-w-[680px] pb-5 text-[18px] whitespace-pre-line">{t.solution}</p>
                    </details>
                  ))}
                </div>
              </section>
            )}
          </div>

          <aside className="grid min-w-0 gap-5 lg:sticky lg:top-6 lg:w-[340px] lg:shrink-0">
            <BeforeYouStart className="hidden lg:block" />

            {otherApps.length > 0 && (
              <div className="rounded-3xl bg-white p-6">
                <h2 className="text-[22px] leading-tight font-bold">Other apps for {device.name}</h2>
                <ul className="mt-3 grid gap-1">
                  {otherApps.map((a) => (
                    <li key={a.id}>
                      <Link href={`/setup/${device.slug}/${a.slug}`} className="flex items-center gap-3 rounded-2xl p-2 hover:bg-foam">
                        <AppLogo src={a.logo} name={a.name} size={44} />
                        <span className="font-bold">{a.name}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="rounded-3xl bg-white p-6">
              <h2 className="text-[22px] leading-tight font-bold">Still stuck?</h2>
              <p className="mt-1.5 text-[18px]">{helpLine} A screenshot of the problem helps.</p>
            </div>
          </aside>
        </div>
      </div>
    </SiteShell>
  );
}
