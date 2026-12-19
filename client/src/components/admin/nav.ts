import { BookOpen, CreditCard, LayoutGrid, Layers, Users, UserRound } from "lucide-react";
import { adminUrl } from "@/lib/auth";

export const navItems = [
  { id: "overview", title: "Overview", href: adminUrl(), icon: LayoutGrid },
  { id: "clients", title: "Clients", href: adminUrl("/clients"), icon: Users },
  { id: "customers", title: "Customers", href: adminUrl("/customers"), icon: UserRound },
  { id: "payments", title: "Payments", href: adminUrl("/transactions"), icon: CreditCard },
  { id: "plans", title: "Plans", href: adminUrl("/presets"), icon: Layers },
  { id: "guides", title: "Setup guides", href: adminUrl("/guides"), icon: BookOpen },
] as const;

export type NavId = (typeof navItems)[number]["id"];

export function activeNav(pathname: string): NavId {
  const hit = [...navItems].reverse().find((n) => (n.id === "overview" ? pathname === n.href || pathname === `${n.href}/` : pathname.startsWith(n.href)));
  return hit?.id ?? "overview";
}
