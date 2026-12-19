"use client";

import { Fragment, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Check, ChevronRight, Copy } from "lucide-react";
import { pickApp, type GuideDevice } from "@/lib/guides";

// Which guide to show first, from the browser's user agent.
export function detectOS() {
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad/.test(ua)) return "ios";
  if (ua.includes("android")) return "android";
  if (ua.includes("win")) return "windows";
  if (ua.includes("mac")) return "macos";
  if (ua.includes("linux")) return "linux";
  return "windows";
}

// App logo, or the app's initials when there is no image.
export function AppLogo({ src, name, size = 56 }: { src?: string | null; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const initials = name
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-foam"
      style={{ width: size, height: size }}
    >
      {src && !failed ? (
        // Logos come from the admin: uploads, files in public/ or other sites, so a plain img.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" width={size} height={size} loading="lazy" className="h-[70%] w-[70%] object-contain" onError={() => setFailed(true)} />
      ) : (
        <span className="font-bold tracking-tight text-sea-deep" style={{ fontSize: size * 0.36 }}>
          {initials}
        </span>
      )}
    </div>
  );
}

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-5">
      <ol className="flex flex-wrap items-center gap-1.5 font-semibold">
        {items.map((item, i) => (
          <Fragment key={item.label}>
            {i > 0 && <ChevronRight aria-hidden="true" size={16} className="text-ink/40" />}
            <li>
              {item.href ? (
                <Link href={item.href} className="underline-offset-4 hover:underline">
                  {item.label}
                </Link>
              ) : (
                <span aria-current="page" className="text-ink/60">
                  {item.label}
                </span>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}

export function RecommendedTag() {
  return <span className="inline-flex rounded-full bg-sand px-3 py-1 text-[15px] font-bold text-ink-deep">Our pick</span>;
}

export function CommandLine({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-3 flex items-center gap-2 rounded-2xl bg-ink-deep py-2 pr-2 pl-4 text-white">
      <code className="min-w-0 flex-1 overflow-x-auto py-1.5 font-mono text-[15px] whitespace-nowrap">{command}</code>
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(command);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        }}
        className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-white/12 px-3.5 text-[15px] font-bold hover:bg-white/20"
      >
        {copied ? <Check size={16} /> : <Copy size={16} />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

const noop = () => () => {};

/** "Looks like you're on Android": the guide we suggest for the visitor's own device. */
export function ThisDevice({ devices }: { devices: GuideDevice[] }) {
  const detected = useSyncExternalStore(noop, detectOS, () => "");
  const device = devices.find((d) => d.slug === detected && d.apps.length > 0);
  if (!device) return null;
  const pick = pickApp(device);

  return (
    <section aria-labelledby="this-device" className="mt-5 flex flex-wrap items-center gap-6 rounded-3xl bg-ink p-6 text-white sm:p-8">
      <AppLogo src={pick.logo} name={pick.name} size={72} />
      <div className="min-w-0 flex-[1_1_300px]">
        <h2 id="this-device" className="text-[clamp(24px,2.6vw,32px)] leading-tight font-bold tracking-[-0.02em]">
          Looks like you&apos;re on {device.name}
        </h2>
        <p className="mt-1 text-[19px] text-sky">
          We suggest {pick.name}. {pick.summary}
        </p>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Link
          href={`/setup/${device.slug}/${pick.slug}`}
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-coral px-6 text-[18px] font-bold text-coral-ink hover:bg-[#ff7357]"
        >
          Open the {pick.name} guide
        </Link>
        {device.apps.length > 1 && (
          <Link
            href={`/setup/${device.slug}`}
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-white px-6 text-[18px] font-bold text-ink hover:bg-foam"
          >
            Other apps
          </Link>
        )}
      </div>
    </section>
  );
}
