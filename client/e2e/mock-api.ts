import fs from "node:fs";
import path from "node:path";
import type { Page, Request } from "@playwright/test";

/** The admin lives under a secret path; tests read it the way Next does. */
export function adminBase(): string {
  let secret = process.env.NEXT_PUBLIC_ADMIN_URI_PATH;
  if (!secret) {
    for (const f of [".env.local", ".env"]) {
      const file = path.join(__dirname, "..", f);
      if (!fs.existsSync(file)) continue;
      const m = fs.readFileSync(file, "utf8").match(/^NEXT_PUBLIC_ADMIN_URI_PATH=(.*)$/m);
      if (m) {
        secret = m[1].trim().replace(/^["']|["']$/g, "");
        break;
      }
    }
  }
  return `/${secret || "admin"}/admin`;
}

const DAY = 86_400_000;
const GB = 1024 ** 3;

function fmt(bytes: number) {
  return `${(bytes / GB).toFixed(2)} GB`;
}

type Over = Partial<{ used: number; limitGB: number; days: number | null; afterUse: number; enable: boolean; online: boolean; customer: [string, string] | null; xuiId: string; seenAgo: number; comment: string }>;

/** The panel's record ids: one per client, the same on every inbound. */
export const clientIds: Record<string, number> = { nimal: 11, chamara: 12, hasitha: 13, dilini: 14, amaya: 15, "test-01": 16, fresh: 17, ravindu: 18 };

function client(name: string, inboundId: number, o: Over = {}) {
  const now = Date.now();
  const limit = (o.limitGB ?? 100) * GB;
  const used = (o.used ?? 10) * GB;
  const expiry =
    o.afterUse !== undefined
      ? { type: "after_first_use", date: null, isExpired: false, remainingDays: 0, durationDays: o.afterUse, durationMs: o.afterUse * DAY }
      : o.days === null
        ? { type: "unlimited", date: null, isExpired: false, remainingDays: 0, durationDays: 0, durationMs: 0 }
        : { type: "fixed", date: new Date(now + (o.days ?? 20) * DAY + 3_600_000).toISOString(), isExpired: (o.days ?? 20) < 0, remainingDays: Math.max(0, o.days ?? 20), durationDays: 0, durationMs: 0 };
  const customer = o.customer === undefined ? null : o.customer;
  return {
    id: o.xuiId ?? `uuid-${name}`,
    xuiId: o.xuiId ?? `uuid-${name}`,
    clientId: clientIds[name] ?? 0,
    linkId: `link-${name}`,
    inboundId,
    inboundIds: [inboundId],
    email: name,
    customerId: customer ? `cust-${name}` : null,
    customerName: customer?.[0] ?? null,
    customerEmail: customer?.[1] ?? null,
    enable: o.enable ?? true,
    flow: "",
    limitIp: 1,
    limitHwid: 0,
    group: "",
    lastOnline: o.online ? now : now - (o.seenAgo ?? 3) * 3_600_000,
    subId: `sub${name}`,
    comment: o.comment ?? "",
    reset: 0,
    tgId: 0,
    totalGB: limit,
    expiryTime: 0,
    expiry,
    traffic: {
      up: used / 10,
      down: (used * 9) / 10,
      totalUsed: used,
      upFormatted: fmt(used / 10),
      downFormatted: fmt((used * 9) / 10),
      totalUsedFormatted: fmt(used),
      totalLimit: o.limitGB === 0 ? 0 : limit,
      totalLimitFormatted: o.limitGB === 0 ? "Unlimited" : fmt(limit),
      percentUsed: o.limitGB === 0 ? 0 : Math.round((used / limit) * 1000) / 10,
    },
    isOnline: o.online ?? false,
    statsEnabled: true,
  };
}

/**
 * Eight clients on two inbounds, one of them (chamara) on both.
 * online: nimal, chamara, dilini. attention: nimal (out of data), chamara (ends in 2 days),
 * hasitha (ended), amaya (almost out). off: test-01. not started: fresh.
 */
export function inbounds() {
  const chamara = (ib: number) => client("chamara", ib, { used: 59, days: 2, online: true, customer: ["Chamara Silva", "chamara@example.com"], xuiId: "uuid-chamara" });
  const stream = { network: "tcp", security: "reality", realitySettings: { serverNames: ["example.com"], shortIds: ["ab"], settings: { publicKey: "pk", fingerprint: "chrome" } } };
  return [
    {
      id: 1, remark: "Reality", protocol: "vless", port: 443, enable: true, up: 2 * 1024 * GB, down: 6 * 1024 * GB, total: 0,
      upFormatted: "2 TB", downFormatted: "6 TB", totalFormatted: "Unlimited", streamSettings: stream,
      clients: [
        client("nimal", 1, { used: 100, days: 14, online: true, customer: ["Nimal Perera", "nimal@example.com"] }),
        chamara(1),
        client("hasitha", 1, { used: 40, days: -3, customer: ["Hasitha F", "hasitha@example.com"] }),
        client("dilini", 1, { used: 29, limitGB: 300, days: 30, online: true, customer: ["Dilini K", "dilini@example.com"] }),
        client("amaya", 1, { used: 95, days: 20, comment: "office laptop" }),
        client("test-01", 1, { used: 0, limitGB: 10, enable: false, days: -60 }),
        client("fresh", 1, { used: 0, afterUse: 30 }),
      ],
    },
    {
      id: 2, remark: "WebSocket", protocol: "vless", port: 8443, enable: true, up: 100 * GB, down: 900 * GB, total: 0,
      upFormatted: "100 GB", downFormatted: "900 GB", totalFormatted: "Unlimited", streamSettings: { network: "ws", security: "none", wsSettings: { path: "/ws" } },
      clients: [chamara(2), client("ravindu", 2, { used: 12, limitGB: 0, days: null })],
    },
  ].map((ib) => ({ ...ib, clientCount: ib.clients.length }));
}

export const serverStatus = {
  cpu: 23.4, cpuCores: 4,
  mem: { current: 2.5 * GB, total: 6 * GB },
  disk: { current: 48 * GB, total: 100 * GB },
  xray: { state: "running", errorMsg: "", version: "26.10.21" },
  panelVersion: "3.12.0", uptime: 41 * 86400 + 6 * 3600, loads: [0.5, 0.4, 0.3],
  tcpCount: 214, udpCount: 30, netIO: { up: 1, down: 1 }, netTraffic: { sent: 3 * 1024 * GB, recv: 4 * 1024 * GB },
};

export const presets = [
  { id: "p1", name: "Basic", quotaGB: 100, days: 30, amount: 250, currency: "LKR", isActive: true, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" },
  { id: "p2", name: "Pro", quotaGB: 300, days: 30, amount: 500, currency: "LKR", isActive: true, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" },
];

/** This month: 500 + 250 paid and 500 unpaid. Last month: 500 paid. */
export function payments() {
  const now = new Date();
  const thisMonth = (day: number) => new Date(now.getFullYear(), now.getMonth(), Math.min(day, now.getDate()), 10).toISOString();
  const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 12, 10).toISOString();
  const pay = (id: string, who: string, amount: number, status: string, date: string, preset = presets[0]) => ({
    id, customerId: `cust-${who}`, customerEmail: `${who}@example.com`, customerName: who[0].toUpperCase() + who.slice(1),
    clientLinkId: `link-${who}`, clientEmail: who as string | null,
    inboundId: 1, quotaGB: preset.quotaGB, amountPaid: amount, currency: "LKR", paymentDate: date, status,
    cycleStart: null, cycleEnd: null, isNewClient: false, notes: null, presetId: preset.id, createdAt: date, updatedAt: date, preset,
  });
  return [
    pay("pay1", "dilini", 500, "PAID", thisMonth(2), presets[1]),
    pay("pay2", "chamara", 250, "PAID", thisMonth(1)),
    pay("pay3", "pasan", 500, "UNPAID", thisMonth(1), presets[1]),
    pay("pay4", "dilini", 500, "PAID", lastMonth, presets[1]),
  ];
}

export function customers() {
  return [
    { id: "cust-chamara", email: "chamara@example.com", name: "Chamara Silva", notes: null, status: "ACTIVE", createdAt: "2026-10-01T00:00:00Z", updatedAt: "2026-10-01T00:00:00Z", totalPaid: 750, unpaidCount: 0, totalPayments: 3, linkedClients: [{ id: "link-chamara", clientId: 12, email: "chamara" }] },
    { id: "cust-dilini", email: "dilini@example.com", name: "Dilini K", notes: "Pays by bank transfer", status: "ACTIVE", createdAt: "2026-03-01T00:00:00Z", updatedAt: "2026-03-01T00:00:00Z", totalPaid: 5000, unpaidCount: 0, totalPayments: 10, linkedClients: [{ id: "link-dilini", clientId: 14, email: "dilini" }] },
  ];
}

const step = (title: string, body: string, command: string | null = null) => ({ title, body, command, image: null });

export function guides() {
  const app = (id: string, deviceId: string, slug: string, name: string, position: number, extra: Record<string, unknown> = {}) => ({
    id, deviceId, slug, name, position, summary: `${name} is a good app.`, recommended: false, published: true, logo: null, note: null,
    downloads: [{ label: "Get it", url: `https://example.com/${slug}` }],
    installSteps: [step("Install it", "Open the store and install it.")],
    connectSteps: [step("Copy your link", "Copy the whole link."), step("Import it", "Tap plus, then import.")],
    problems: [], updatedAt: "2026-12-01T00:00:00Z", ...extra,
  });
  return {
    updatedAt: "2026-12-01T00:00:00Z",
    problems: [{ problem: "No website opens", solution: "Check your plan on the usage page." }],
    devices: [
      { id: "dev-android", slug: "android", name: "Android", short: "Phones and tablets", published: true, position: 0, apps: [
        app("app-v2rayng", "dev-android", "v2rayng", "v2rayNG", 0, { recommended: true }),
        app("app-draft", "dev-android", "draft-app", "Draft App", 1, { published: false }),
      ] },
      { id: "dev-windows", slug: "windows", name: "Windows", short: "Windows 10 and 11", published: true, position: 1, apps: [
        app("app-netmod", "dev-windows", "netmod", "NetMod Client", 0),
      ] },
    ],
  };
}

export interface Recorded {
  host: string;
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
}

/** Answers every /api call from the fixtures above and records the requests. */
export const PING_HOST = "ping.e2e.test";

// How /api/ping answers request n of the usage page's connection check:
// a delay in ms, "drop" for a request that never comes back, or "limit" for
// the server's 429.
export type PingAnswer = (n: number) => number | "drop" | "limit";

// pingHostDown: the connection check's direct address (NEXT_PUBLIC_PING_URL,
// https://ping.e2e.test in the tests) doesn't answer, as on a network that
// blocks its port.
export async function mockApi(page: Page, opts: { signedIn?: boolean; linkReport?: unknown; ping?: PingAnswer; pingHostDown?: boolean } = {}) {
  const calls: Recorded[] = [];
  const ok = (obj: unknown, extra: Record<string, unknown> = {}) => ({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, obj, ...extra }) });

  await page.route("**/api/**", async (route) => {
    const req: Request = route.request();
    const url = new URL(req.url());
    const p = url.pathname.replace(/^\/api/, "");
    const method = req.method();
    let body: unknown = null;
    try {
      body = req.postDataJSON();
    } catch {
      body = req.postData();
    }
    calls.push({ host: url.host, method, path: p, query: Object.fromEntries(url.searchParams), body });

    if (p === "/ping") {
      if (opts.pingHostDown && url.host === PING_HOST) return route.abort("connectionrefused");
      // The direct address is another origin: answer the way its nginx does.
      const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "Retry-After" };
      const answer = opts.ping?.(Number(url.searchParams.get("n"))) ?? 0;
      if (answer === "drop") return route.abort("timedout");
      if (answer === "limit") return route.fulfill({ status: 429, headers: { ...cors, "Retry-After": "42" }, contentType: "application/json", body: JSON.stringify({ success: false, msg: "Too Many Requests" }) });
      if (answer > 0) await new Promise((r) => setTimeout(r, answer));
      return route.fulfill({ status: 204, headers: { ...cors, "Cache-Control": "no-store" } });
    }
    if (p === "/auth/session") {
      return opts.signedIn === false
        ? route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ success: false, msg: "Unauthenticated." }) })
        : route.fulfill(ok({ user: { id: 1, name: "Admin", email: "admin@example.com", needsPasswordChange: false } }));
    }
    if (p === "/admin/inbounds") return route.fulfill(ok(inbounds()));
    if (p === "/admin/server/status") return route.fulfill(ok(serverStatus));
    if (p === "/admin/payments/all") return route.fulfill(ok(payments(), { pagination: { total: 4, page: 1, limit: 10000, totalPages: 1 } }));
    if (/^\/admin\/(payments|presets|customers)\/[^/]+$/.test(p) && method === "PUT") return route.fulfill(ok(null, { msg: "Saved." }));
    if (p.startsWith("/admin/payments/") && method === "GET") {
      const only = url.searchParams.get("client");
      return route.fulfill(ok(payments().filter((x) => (p.endsWith(x.customerId!) || p.endsWith(x.customerEmail!)) && (!only || x.clientEmail === only))));
    }
    if (p === "/admin/payments" && method === "POST") return route.fulfill(ok({ id: "pay-new", ...(body as object) }, { msg: "Payment recorded." }));
    if (p === "/admin/client-links/report") return route.fulfill(ok(opts.linkReport ?? null));
    if ((p === "/admin/client/link" || p === "/admin/client/unlink") && method === "POST") return route.fulfill(ok(null, { msg: "Saved." }));
    if (p === "/admin/customers" || p === "/admin/customers/") return route.fulfill(ok(customers(), { pagination: { total: 2, page: 1, limit: 50, totalPages: 1 } }));
    if (p.startsWith("/admin/presets")) return route.fulfill(ok(presets, { pagination: { total: 2, page: 1, limit: 50, totalPages: 1 } }));
    if (p === "/admin/guides" && method === "GET") return route.fulfill(ok(guides()));
    if (p === "/admin/guides/order" && method === "PUT") {
      const g = guides();
      const b = body as { devices?: string[]; deviceId?: string; apps?: string[] };
      if (b.devices) g.devices = b.devices.map((id) => g.devices.find((d) => d.id === id)!);
      return route.fulfill(ok(g));
    }
    if (p === "/admin/guides/problems" && method === "PUT") return route.fulfill(ok((body as { problems: unknown[] }).problems));
    if (p === "/admin/guides/images" && method === "POST") return route.fulfill(ok({ url: "/api/guides/images/abc123.png" }));
    if (p === "/admin/guides/devices" && method === "POST") return route.fulfill(ok({ id: "dev-new", position: 2, apps: [], ...(body as object) }));
    if (p.startsWith("/admin/guides/devices/") && method === "PUT") {
      const d = guides().devices.find((x) => p.endsWith(x.id))!;
      return route.fulfill(ok({ ...d, ...(body as object) }));
    }
    if (p === "/admin/guides/apps" && method === "POST") return route.fulfill(ok({ id: "app-new", position: 5, updatedAt: "2026-12-18T00:00:00Z", ...(body as object) }));
    if (p.startsWith("/admin/guides/apps/") && method === "PUT") return route.fulfill(ok({ id: p.split("/").pop(), position: 0, updatedAt: "2026-12-18T00:00:00Z", ...(body as object) }));
    if (p.startsWith("/admin/guides/") && method === "DELETE") return route.fulfill(ok(null));
    if (p === "/admin/client/update" && method === "PUT") return route.fulfill(ok(null, { msg: "Client updated." }));
    if (p === "/admin/client/sync" && method === "POST") return route.fulfill(ok(null, { msg: "8 clients matched." }));
    if (p === "/admin/client/reset-cycle" && method === "POST") return route.fulfill(ok(null, { msg: "Cycle reset." }));
    if (p.startsWith("/external/getUsage/")) {
      const key = decodeURIComponent(p.split("/").pop()!);
      const found = inbounds().flatMap((ib) => ib.clients).find((c) => c.subId === key || c.email === key);
      if (!found) return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ success: false, msg: "Client not found." }) });
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          lookup: found.subId === key ? "link" : "name",
          serverStatus: "Online",
          user: {
            name: found.email, status: "Active", isOnline: found.isOnline, lastOnline: found.lastOnline,
            quota: { download: found.traffic.down / GB, upload: found.traffic.up / GB, totalUsed: found.traffic.totalUsed / GB, total: found.traffic.totalLimit ? found.traffic.totalLimit / GB : null },
            expiry: { timestamp: null, date: null, remaining: "20 days", pending_duration: null },
          },
        }),
      });
    }
    if (p.startsWith("/admin/client/links")) return route.fulfill(ok(["vless://uuid-nimal@example.com:443?type=tcp&security=reality#Reality-nimal"]));
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ success: false, msg: `No mock for ${method} ${p}` }) });
  });

  return calls;
}

export async function useTheme(page: Page, theme: "light" | "dark") {
  // Only a starting point: a later choice in the page survives reloads.
  await page.addInitScript((t) => {
    if (!window.localStorage.getItem("theme")) window.localStorage.setItem("theme", t);
  }, theme);
}
