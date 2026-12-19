import type React from "react";
import Navbar from "./navbar";
import Footer from "./footer";

// Frame shared by every public page: header, page, footer. The header sits on
// the page's own background, so pages pass the colour they start with.
export default function SiteShell({
  children,
  tone = "sky",
}: {
  children: React.ReactNode;
  tone?: "sky" | "white";
}) {
  return (
    <div
      className={`flex min-h-screen flex-col font-site text-[17px] leading-normal text-ink-deep selection:bg-coral/30 ${
        tone === "sky" ? "bg-sky" : "bg-white"
      }`}
    >
      <Navbar />
      <main className="relative flex-1">{children}</main>
      <Footer />
    </div>
  );
}

// Pill-shaped link button used across the public pages.
export function PillLink({
  href,
  children,
  variant = "coral",
  external = false,
  className = "",
}: {
  href: string;
  children: React.ReactNode;
  variant?: "coral" | "ink" | "white";
  external?: boolean;
  className?: string;
}) {
  const colours = {
    coral: "bg-coral text-coral-ink hover:bg-[#ff7357]",
    ink: "bg-ink text-white hover:bg-ink-deep",
    white: "bg-white text-ink hover:bg-foam",
  }[variant];
  return (
    <a
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-[18px] font-bold transition-colors focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-coral ${colours} ${className}`}
    >
      {children}
    </a>
  );
}
