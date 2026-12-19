import Link from "next/link";
import { PUBLIC_PAGES_ENABLED, homeHref } from "@/lib/site";

export default function Footer() {
  return (
    <footer className="bg-coral text-coral-ink">
      <div className="site-container flex flex-wrap items-center justify-between gap-x-10 gap-y-3 py-9 font-semibold">
        <Link href={homeHref} className="text-[24px] font-bold tracking-[-0.02em]">
          NextuneLK
        </Link>
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-7 gap-y-2">
          {PUBLIC_PAGES_ENABLED ? (
            <Link href="/setup" className="underline-offset-4 hover:underline">
              Setup guides
            </Link>
          ) : (
            <span aria-disabled="true" title="Coming soon" className="cursor-not-allowed select-none opacity-45">
              Setup guides
            </span>
          )}
          <Link href="/usage" className="underline-offset-4 hover:underline">
            Check usage
          </Link>
        </nav>
      </div>
    </footer>
  );
}
