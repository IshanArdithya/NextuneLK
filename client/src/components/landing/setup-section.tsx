import DeviceList, { GuidesUnavailable } from "./device-list";
import { getGuides } from "@/lib/guides-server";

export default async function SetupSection() {
  const guides = await getGuides();

  return (
    <section id="setup" className="bg-sand py-20">
      <div className="site-container flex flex-wrap gap-x-18 gap-y-10">
        <div className="flex-[1_1_340px]">
          <h2 className="text-[clamp(36px,4.4vw,56px)] leading-none font-bold tracking-[-0.035em]">Set it up in three steps</h2>
          <p className="mt-5 max-w-[380px] text-[19px]">
            Install the app, paste the link we send you, connect. Each guide shows every step.
          </p>
        </div>
        {guides ? <DeviceList devices={guides.devices} className="flex-[2_1_560px]" /> : <GuidesUnavailable className="flex-[2_1_560px]" />}
      </div>
    </section>
  );
}
