import type { ClientData, InboundData } from "./types";

export type ClientState = "active" | "waiting" | "soon" | "low" | "data" | "ended" | "off";

/** A client once, with every inbound it is on. */
export interface Client extends ClientData {
  inbounds: Pick<InboundData, "id" | "remark" | "protocol" | "port" | "streamSettings">[];
  state: ClientState;
  needsAttention: boolean;
}

export const stateLabel: Record<ClientState, string> = {
  active: "Active",
  waiting: "Not started",
  soon: "Ends soon",
  low: "Almost out",
  data: "Out of data",
  ended: "Ended",
  off: "Turned off",
};

/** The colour family a state is drawn in. */
export const stateTone: Record<ClientState, Tone> = {
  active: "good",
  waiting: "neutral",
  soon: "warn",
  low: "warn",
  data: "bad",
  ended: "bad",
  off: "neutral",
};

export type Tone = "good" | "warn" | "bad" | "neutral" | "brand";

const SOON_DAYS = 3;
const LOW_PERCENT = 90;

export function clientState(c: ClientData): ClientState {
  if (!c.enable) return "off";
  if (c.expiry.type === "fixed" && c.expiry.isExpired) return "ended";
  if (c.traffic.totalLimit > 0 && c.traffic.totalUsed >= c.traffic.totalLimit) return "data";
  if (c.expiry.type === "after_first_use") return "waiting";
  if (c.expiry.type === "fixed" && (c.expiry.remainingDays ?? 99) <= SOON_DAYS) return "soon";
  if (c.traffic.totalLimit > 0 && c.traffic.percentUsed >= LOW_PERCENT) return "low";
  return "active";
}

const urgency: Record<ClientState, number> = { data: 0, ended: 1, soon: 2, low: 3, active: 4, waiting: 5, off: 6 };

/** Every client once, the most urgent first, then by name. */
export function flattenClients(inbounds: InboundData[]): Client[] {
  const byId = new Map<string, Client>();
  for (const inbound of inbounds) {
    const ref = { id: inbound.id, remark: inbound.remark, protocol: inbound.protocol, port: inbound.port, streamSettings: inbound.streamSettings };
    for (const c of inbound.clients) {
      const key = c.clientId ? `id:${c.clientId}` : c.xuiId || c.email;
      const seen = byId.get(key);
      if (seen) {
        seen.inbounds.push(ref);
        // The panel reports one traffic total per client; keep the larger reading.
        if (c.traffic.totalUsed > seen.traffic.totalUsed) seen.traffic = c.traffic;
        seen.isOnline ||= c.isOnline;
        seen.customerId ||= c.customerId;
        seen.customerName ||= c.customerName;
        seen.customerEmail ||= c.customerEmail;
        seen.linkId ||= c.linkId;
        continue;
      }
      const state = clientState(c);
      byId.set(key, { ...c, inbounds: [ref], state, needsAttention: state === "soon" || state === "low" || state === "data" || state === "ended" });
    }
  }

  return [...byId.values()].sort((a, b) => urgency[a.state] - urgency[b.state] || a.email.localeCompare(b.email));
}

/** "Ends Sun 21 Dec", "Ended 15 Dec", "30 days after first use", "No end date". */
export function expiryText(c: ClientData, now = Date.now()): string {
  const e = c.expiry;
  if (e.type === "unlimited") return "No end date";
  if (e.type === "after_first_use") return `${e.durationDays ?? 0} days after first use`;
  if (!e.date) return "No end date";
  const d = new Date(e.date);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  const day = d.toLocaleDateString("en-GB", { weekday: Math.abs(d.getTime() - now) < 6 * 864e5 ? "short" : undefined, day: "numeric", month: "short", year: sameYear ? undefined : "numeric" });
  return e.isExpired ? `Ended ${day}` : `Ends ${day}`;
}

export function shortExpiry(c: ClientData): string {
  const e = c.expiry;
  if (e.type === "unlimited") return "No end";
  if (e.type === "after_first_use") return `${e.durationDays ?? 0}d after use`;
  if (e.isExpired) return "Ended";
  const days = e.remainingDays ?? 0;
  return days === 0 ? "Today" : days === 1 ? "1 day" : `${days} days`;
}

export function lastSeen(c: ClientData, now = Date.now()): string {
  if (c.isOnline) return "Online now";
  if (!c.lastOnline) return "Never connected";
  return `${relativeTime(c.lastOnline, now)}`;
}

export function relativeTime(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return "Just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return d === 1 ? "Yesterday" : `${d} days ago`;
  return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\p{N} ._-]/gu, "").split(/[ ._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "")).toUpperCase();
}

export function formatBytes(bytes: number, digits = 1): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const v = bytes / 1024 ** i;
  return `${v >= 100 ? Math.round(v) : v.toFixed(digits)} ${units[i]}`;
}

export function formatMoney(amount: number, currency = "LKR"): string {
  return `${currency} ${Math.round(amount).toLocaleString("en-US")}`;
}

/** "100.00 GB" → "100 GB", "84.40 GB" → "84.4 GB". */
export function tidyBytes(s: string): string {
  return s.replace(/\.00(?= )/, "").replace(/(\.\d)0(?= )/, "$1");
}
