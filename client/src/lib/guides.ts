// Setup guides: which app to install on which device, and how. They live in
// the database and are edited in the admin; the public pages read them through
// lib/guides-server.ts. Shapes match GET /api/guides and /api/admin/guides.

export interface GuideStep {
  title: string;
  body: string;
  command: string | null;
  image: string | null;
}

export interface GuideProblem {
  problem: string;
  solution: string;
}

export interface GuideDownload {
  label: string;
  url: string;
}

export interface GuideApp {
  id: string;
  deviceId: string;
  slug: string;
  name: string;
  summary: string;
  recommended: boolean;
  published: boolean;
  position: number;
  logo: string | null;
  note: string | null;
  downloads: GuideDownload[];
  installSteps: GuideStep[];
  connectSteps: GuideStep[];
  problems: GuideProblem[];
  updatedAt: string;
}

export interface GuideDevice {
  id: string;
  slug: string;
  name: string;
  short: string;
  published: boolean;
  position: number;
  apps: GuideApp[];
}

export interface Guides {
  devices: GuideDevice[];
  problems: GuideProblem[];
  updatedAt: string;
}

/** The cache tag on every read of the guides; saving in the admin clears it. */
export const GUIDES_TAG = "setup-guides";

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function slugify(text: string) {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
}

export function findGuide(guides: Guides, deviceSlug: string, appSlug?: string) {
  const device = guides.devices.find((d) => d.slug === deviceSlug);
  const app = appSlug ? device?.apps.find((a) => a.slug === appSlug) : undefined;
  return { device, app };
}

/** The app to suggest first on a device: the one marked as our pick, else the first. */
export function pickApp(device: GuideDevice) {
  return device.apps.find((a) => a.recommended) ?? device.apps[0];
}
