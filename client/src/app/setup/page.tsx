import type { Metadata } from "next";
import SiteShell from "@/components/landing/site-shell";
import DeviceList, { GuidesUnavailable } from "@/components/landing/device-list";
import { ThisDevice } from "@/components/setup/parts";
import { getGuides } from "@/lib/guides-server";
import { helpLine } from "@/lib/site";

export const metadata: Metadata = { title: "Set up NextuneLK" };

const overview = [
  ["Install the app", "Each guide links to the official download."],
  ["Paste your link", "We send it to you when your plan starts."],
  ["Connect", "Then check you're online on the usage page."],
];

export default async function SetupPage() {
  const guides = await getGuides();

  return (
    <SiteShell>
      <div className="site-container pt-6 pb-16">
        <h1 className="text-[clamp(38px,5.4vw,68px)] leading-none font-bold tracking-[-0.04em]">Set up NextuneLK</h1>
        <p className="mt-4 max-w-[560px] text-[21px]">Three steps on any phone or computer. It takes about five minutes.</p>

        <ol className="mt-9 grid gap-4 md:grid-cols-3">
          {overview.map(([title, body], i) => (
            <li key={title} className="flex gap-4 rounded-3xl bg-white p-6">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink text-[20px] font-bold text-white">
                {i + 1}
              </span>
              <div>
                <h2 className="text-[22px] leading-tight font-bold">{title}</h2>
                <p className="mt-1">{body}</p>
              </div>
            </li>
          ))}
        </ol>

        {guides && <ThisDevice devices={guides.devices} />}
      </div>

      <section aria-labelledby="all-devices" className="bg-sand py-16">
        <div className="site-container flex flex-wrap gap-x-18 gap-y-8">
          <div className="flex-[1_1_300px]">
            <h2 id="all-devices" className="text-[clamp(32px,4vw,48px)] leading-none font-bold tracking-[-0.035em]">
              Choose your device
            </h2>
            <p className="mt-4 max-w-[340px] text-[19px]">Stuck at any point? {helpLine}</p>
          </div>
          {guides ? <DeviceList devices={guides.devices} className="flex-[2_1_560px]" /> : <GuidesUnavailable className="flex-[2_1_560px]" />}
        </div>
      </section>
    </SiteShell>
  );
}
