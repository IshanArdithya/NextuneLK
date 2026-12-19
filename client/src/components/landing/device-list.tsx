import Link from "next/link";
import type { GuideDevice } from "@/lib/guides";

// Big ruled rows, one per device, each opening that device's setup guides.
export default function DeviceList({ devices, className = "" }: { devices: GuideDevice[]; className?: string }) {
  return (
    <ul className={`border-t-[3px] border-ink ${className}`}>
      {devices.map((device) => (
        <li key={device.id}>
          <Link
            href={`/setup/${device.slug}`}
            className="group flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b-[3px] border-ink py-4"
          >
            <span className="text-[clamp(26px,2.6vw,32px)] leading-tight font-bold tracking-[-0.03em] group-hover:underline group-hover:decoration-[3px] group-hover:underline-offset-6">
              {device.name}
            </span>
            <span>{device.apps.map((a) => a.name).join(", ")}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Shown in place of the guides when the API can't be reached. */
export function GuidesUnavailable({ className = "" }: { className?: string }) {
  return (
    <p className={`rounded-3xl bg-white p-6 text-[19px] ${className}`}>
      The setup guides can&apos;t load right now. Please try again in a minute.
    </p>
  );
}
