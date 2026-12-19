"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { homeHref, navLinks } from "@/lib/site";

// Logo on the left; Plans, Setup and a "Check usage" pill on the right. Links to
// pages that are switched off stay visible but grayed out.
export default function Navbar() {
  const onUsage = usePathname() === "/usage";

  return (
    <header className="relative z-10">
      <div className="site-container flex flex-wrap items-center justify-between gap-x-8 gap-y-1 py-4">
        <Link href={homeHref} className="py-2 text-[24px] font-bold tracking-[-0.02em] text-ink">
          NextuneLK
        </Link>
        <nav aria-label="Main" className="flex flex-wrap items-center gap-x-7 gap-y-1 font-semibold text-ink">
          {navLinks.map((link) =>
            link.enabled ? (
              <Link key={link.label} href={link.href} className="py-2.5 hover:opacity-75">
                {link.label}
              </Link>
            ) : (
              <span
                key={link.label}
                aria-disabled="true"
                title="Coming soon"
                className="cursor-not-allowed select-none py-2.5 text-ink/35"
              >
                {link.label}
              </span>
            )
          )}
          <Link
            href="/usage"
            aria-current={onUsage ? "page" : undefined}
            className="rounded-full bg-ink px-5 py-2.5 text-white transition-colors hover:bg-ink-deep"
          >
            Check usage
          </Link>
        </nav>
      </div>
    </header>
  );
}
