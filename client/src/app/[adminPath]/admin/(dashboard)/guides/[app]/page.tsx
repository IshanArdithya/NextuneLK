import { Suspense } from "react";
import type { Metadata } from "next";
import AppEditor from "@/components/admin/guides/app-editor";

export const metadata: Metadata = { title: "Edit guide | NextuneLK admin" };

export default async function GuideEditorPage({ params }: { params: Promise<{ app: string }> }) {
  const { app } = await params;
  return (
    <Suspense>
      <AppEditor key={app} appId={app} />
    </Suspense>
  );
}
