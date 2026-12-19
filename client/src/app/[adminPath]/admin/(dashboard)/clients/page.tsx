import { Suspense } from "react";
import ClientsView from "@/components/admin/clients-view";

export const metadata = { title: "Clients | NextuneLK admin" };

export default function ClientsPage() {
  return (
    <Suspense>
      <ClientsView />
    </Suspense>
  );
}
