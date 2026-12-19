// Measures the visitor's connection to our server from their own browser: a
// burst of tiny requests to /api/ping, timed one after another. The API runs
// on the same machine as the VPN, so this is their real route to the VPN.
// Browsers can't send real pings, so a request that never comes back stands
// in for a lost packet.
//
// The site itself sits behind Cloudflare, whose nearest edge to Sri Lanka is
// in Mumbai, so a test through the site measures a detour. NEXT_PUBLIC_PING_URL
// names an address that reaches the server directly, as the VPN does.

export type Verdict = "good" | "slower" | "slow" | "unstable" | "lossy";

export type Quality = {
  verdict: Verdict;
  ping: number | null; // median round trip, ms
  jitter: number | null; // mean change between consecutive round trips, ms
  low: number | null;
  high: number | null;
  lost: number;
  sent: number;
};

const SAMPLES = 20;
const GAP_MS = 100;
const TIMEOUT_MS = 2000;

// Sri Lanka to Singapore is usually 40 to 60 ms.
export const USUAL_PING = "40 to 60";
const SLOWER_MS = 90;
const SLOW_MS = 150;
const JITTER_MS = 30;

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true });
  });

// The server answered "too many tests"; wait this many seconds.
export type Limited = { limited: number };

async function roundTrip(url: string, signal: AbortSignal): Promise<number | null | Limited> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
  const stop = () => timeout.abort();
  signal.addEventListener("abort", stop, { once: true });
  const start = performance.now();
  try {
    const res = await fetch(url, { cache: "no-store", signal: timeout.signal });
    if (res.status === 429) return { limited: Math.max(Number(res.headers.get("Retry-After")) || 60, 1) };
    return performance.now() - start;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function judge(times: (number | null)[]): Quality {
  const got = times.filter((t): t is number => t !== null);
  const sent = times.length;
  const lost = sent - got.length;
  if (got.length === 0) return { verdict: "lossy", ping: null, jitter: null, low: null, high: null, lost, sent };

  const ping = Math.round(median(got));
  let changes = 0;
  for (let i = 1; i < got.length; i++) changes += Math.abs(got[i] - got[i - 1]);
  const jitter = got.length > 1 ? Math.round(changes / (got.length - 1)) : 0;
  const sorted = [...got].sort((a, b) => a - b);
  const low = Math.round(sorted[0]);
  // the 90th percentile, so one stray spike doesn't set the range
  const high = Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))]);

  const verdict: Verdict =
    lost / sent >= 0.1 ? "lossy"
    : ping > SLOW_MS ? "slow"
    : jitter > JITTER_MS || lost > 0 ? "unstable"
    : ping > SLOWER_MS ? "slower"
    : "good";

  return { verdict, ping, jitter, low, high, lost, sent };
}

// Seconds to wait after a test before "Test again" works, and how old a test
// may be before a refresh of the usage runs a new one. Together they keep a
// visitor well under the server's limit of 3 tests a minute.
export const RETEST_AFTER_S = 30;
export const STALE_AFTER_MS = 2 * 60_000;

const DIRECT = process.env.NEXT_PUBLIC_PING_URL ? `${process.env.NEXT_PUBLIC_PING_URL.replace(/\/+$/, "")}/api/ping` : null;
const VIA_SITE = `${process.env.NEXT_PUBLIC_API_BASE_URL ?? ""}/api/ping`;

export async function checkConnection(signal: AbortSignal): Promise<Quality | Limited | null> {
  // The first request also sets up the connection, so it isn't counted. If
  // the direct address doesn't answer (a network that blocks its port, say),
  // test through the site instead.
  let base = DIRECT ?? VIA_SITE;
  let first = await roundTrip(`${base}?n=0`, signal);
  if (first === null && base !== VIA_SITE && !signal.aborted) {
    base = VIA_SITE;
    first = await roundTrip(`${base}?n=0`, signal);
  }
  if (first !== null && typeof first === "object") return first;
  const times: (number | null)[] = [];
  for (let i = 1; i <= SAMPLES; i++) {
    if (signal.aborted) return null;
    const t = await roundTrip(`${base}?n=${i}`, signal);
    if (t !== null && typeof t === "object") return t;
    times.push(t);
    await wait(GAP_MS, signal);
  }

  return signal.aborted ? null : judge(times);
}
