import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import SiteShell, { PillLink } from "@/components/landing/site-shell";
import { GuidesUnavailable } from "@/components/landing/device-list";
import { AppLogo, Breadcrumbs, RecommendedTag } from "@/components/setup/parts";
import { findGuide } from "@/lib/guides";
import { getGuides } from "@/lib/guides-server";

type Props = { params: Promise<{ os: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const guides = await getGuides();
  const { device } = guides ? findGuide(guides, (await params).os) : { device: undefined };
  return { title: device ? `Set up NextuneLK on ${device.name}` : "Set up NextuneLK" };
}

export default async function DevicePage({ params }: Props) {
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

  const { device } = findGuide(guides, (await params).os);
  if (!device) notFound();

  // our pick first
  const apps = [...device.apps].sort((a, b) => Number(b.recommended) - Number(a.recommended));

  return (
    <SiteShell>
      <div className="site-container pt-6 pb-20">
        <Breadcrumbs items={[{ label: "Setup", href: "/setup" }, { label: device.name }]} />
        <h1 className="text-[clamp(38px,5.4vw,68px)] leading-none font-bold tracking-[-0.04em]">{device.name}</h1>
        <p className="mt-4 text-[21px]">
          {apps.length === 0
            ? "Guides for this device are on their way."
            : apps.length === 1
              ? "One app to install, then paste your link."
              : "Pick an app. If you're not sure, use our pick."}
        </p>

        <ul className="mt-9 grid gap-5">
          {apps.map((app) => (
            <li key={app.id} className="flex flex-wrap items-center gap-x-7 gap-y-5 rounded-3xl bg-white p-6 sm:p-8">
              <AppLogo src={app.logo} name={app.name} size={72} />
              <div className="min-w-0 flex-[1_1_320px]">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-[clamp(26px,2.8vw,34px)] leading-tight font-bold tracking-[-0.03em]">{app.name}</h2>
                  {app.recommended && <RecommendedTag />}
                </div>
                <p className="mt-1.5 max-w-[620px] text-[19px]">{app.summary}</p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <PillLink href={`/setup/${device.slug}/${app.slug}`} variant={app.recommended ? "coral" : "ink"}>
                  Open the guide
                </PillLink>
              </div>
            </li>
          ))}
        </ul>

        <p className="mt-8 text-[19px]">
          On another device?{" "}
          <Link href="/setup" className="font-bold underline underline-offset-4">
            See all devices
          </Link>
        </p>
      </div>
    </SiteShell>
  );
}
