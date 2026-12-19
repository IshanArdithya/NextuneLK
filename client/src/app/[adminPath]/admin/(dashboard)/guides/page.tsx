import type { Metadata } from "next";
import GuidesView from "@/components/admin/guides/guides-view";

export const metadata: Metadata = { title: "Setup guides | NextuneLK admin" };

export default function GuidesPage() {
  return <GuidesView />;
}
