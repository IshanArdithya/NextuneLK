import { connection } from "next/server";
import { GUIDES_TAG, type Guides } from "./guides";

// Server-side only: the Next server talks to the API directly, not through
// the browser-facing /api rewrite.
export const apiOrigin = (process.env.API_INTERNAL_URL || "http://localhost:8001").replace(/\/$/, "");

/**
 * The published guides. Pages render on request (never at build time, when the
 * API may not be reachable), but the data comes from Next's cache: it is
 * fetched once, kept for a day, and dropped as soon as the admin saves a
 * change (see app/actions/guides.ts). Failed answers are never cached.
 */
export async function getGuides(): Promise<Guides | null> {
  await connection();
  try {
    const res = await fetch(`${apiOrigin}/api/guides`, { next: { tags: [GUIDES_TAG], revalidate: 86400 } });
    if (!res.ok) return null;
    const body = await res.json();
    return body?.obj ?? null;
  } catch {
    return null;
  }
}
