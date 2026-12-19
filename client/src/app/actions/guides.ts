"use server";

import { cookies } from "next/headers";
import { updateTag } from "next/cache";
import { GUIDES_TAG } from "@/lib/guides";
import { apiOrigin } from "@/lib/guides-server";

/**
 * Drops the cached setup guides so the public pages show an admin's change
 * straight away. Only for a signed-in admin: the session cookie is checked
 * against the API first.
 */
export async function refreshGuides(): Promise<boolean> {
  const cookie = (await cookies()).toString();
  if (!cookie) return false;

  const res = await fetch(`${apiOrigin}/api/auth/session`, { headers: { cookie, accept: "application/json" }, cache: "no-store" }).catch(() => null);
  if (!res?.ok) return false;
  const body = await res.json().catch(() => null);
  if (!body?.obj?.user) return false;

  updateTag(GUIDES_TAG);
  return true;
}
