"use client";

import { useCallback, useEffect, useState } from "react";
import api, { apiError } from "@/lib/api";
import type { Guides } from "@/lib/guides";
import { refreshGuides } from "@/app/actions/guides";

/** Every guide, hidden ones included, for the admin. */
export function useAdminGuides() {
  const [guides, setGuides] = useState<Guides | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get("/admin/guides");
      setGuides(res.data.obj);
      setError(null);
    } catch (err) {
      setError(apiError(err, "Could not load the setup guides."));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .get("/admin/guides")
      .then((res) => !cancelled && setGuides(res.data.obj))
      .catch((err) => !cancelled && setError(apiError(err, "Could not load the setup guides.")));
    return () => {
      cancelled = true;
    };
  }, []);

  return { guides, setGuides, error, reload: load };
}

/**
 * After any change: drop the public site's cached copy so visitors see it now.
 * Failing here is not fatal (the cache also expires within a day), so it only
 * reports whether it worked.
 */
export async function publishGuides() {
  try {
    return await refreshGuides();
  } catch {
    return false;
  }
}
