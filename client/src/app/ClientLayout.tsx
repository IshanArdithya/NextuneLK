"use client";

import type React from "react";
import { usePathname } from "next/navigation";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/toaster";

export default function ClientLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // The public site is designed light-only; only the admin area (/{secret}/admin/...) follows the theme.
  const isAdmin = usePathname().split("/")[2] === "admin";

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem forcedTheme={isAdmin ? undefined : "light"}>
      {children}
      <Toaster />
    </ThemeProvider>
  );
}
