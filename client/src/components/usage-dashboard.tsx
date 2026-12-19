"use client";

import { Suspense, useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { AlertCircle, Loader2, RefreshCw } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { isAxiosError } from "axios";
import api from "@/lib/api";
import { checkConnection, RETEST_AFTER_S, STALE_AFTER_MS, USUAL_PING, type Quality } from "@/lib/connection-check";
import { Boat, WaveEdge } from "@/components/landing/sea-art";
import { helpLine } from "@/lib/site";

// ─── Types ───────────────────────────────────────────────────────────────────

type UserStatus =
  | "Active"
  | "Inactive - Quota Exceeded"
  | "Expired"
  | "Disabled"
  | "Unknown";

interface DashboardData {
  username: string;
  status: UserStatus;
  download: number;
  upload: number;
  remaining: number | null;
  total: number | null;
  used: number;
  expiry_date: string | null;
  expiry_remaining: string | null;
  expiry_pending_duration: string | null;
  server_status: "Online" | "Issues Detected" | "Offline" | "Maintenance";
  last_checked: string;
  is_online: boolean;
  last_online: number | null;
}

interface ErrorModal {
  type: "not_found" | "link_not_found" | "server_error" | "rate_limit" | null;
  visible: boolean;
}

// How the page remembers someone between visits: their private link's code
// (from /usage?u=<code>), or the username they typed.
const LINK_KEY = "nextune_usage_link";
const NAME_KEY = "nextune_username";

type Lookup = { key: string; viaLink: boolean };

// ─── Helpers ─────────────────────────────────────────────────────────────────

const formatLastChecked = (secondsAgo: number): string => {
  if (secondsAgo < 60) return "just now";
  const m = Math.floor(secondsAgo / 60);
  if (m === 1) return "1 min ago";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h === 1) return "1 hr ago";
  return `${h} hrs ago`;
};

const formatLastOnline = (timestamp: number | null): string => {
  if (!timestamp || timestamp <= 0) return "Never";
  const now = Date.now();
  const diff = now - timestamp;
  if (diff < 60_000) return "just now";
  const m = Math.floor(diff / 60_000);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(diff / 3_600_000);
  if (h < 24) return `${h} hr${h > 1 ? "s" : ""} ago`;
  const d = Math.floor(diff / 86_400_000);
  if (d < 30) return `${d} day${d > 1 ? "s" : ""} ago`;
  return new Date(timestamp).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

// Plain-language account status, shown only when something is wrong.
const statusNote = (status: string): string | null => {
  if (status === "Active") return null;
  if (status === "Disabled") return "This account is turned off. Message us to turn it back on.";
  return "This plan is not active right now: it has ended or run out of data.";
};

const serverDot: Record<string, string> = {
  Online: "bg-[#14845f]",
  "Issues Detected": "bg-[#d48a00]",
  Offline: "bg-coral",
};

const gb = (v: number) => `${Number(v.toFixed(1))} GB`;

const fullDate = (value: string) =>
  new Date(value).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });

// Where the used data went: one bar split into downloads and uploads, with
// the amounts in a legend so nothing depends on telling the colours apart.
function DataBreakdown({ download, upload }: { download: number; upload: number }) {
  const sum = download + upload;
  const parts = [
    { key: "down", label: "Downloaded", value: download, swatch: "bg-sea-deep" },
    { key: "up", label: "Uploaded", value: upload, swatch: "bg-sand" },
  ];
  const share = (v: number) => (sum > 0 ? Math.round((v / sum) * 100) : 0);

  return (
    <section aria-labelledby="breakdown-title" className="mt-8 border-t-2 border-rule pt-6">
      <h2 id="breakdown-title" className="text-[19px] font-bold">
        {sum > 0 ? `Where your ${gb(sum)} went` : "Nothing used yet"}
      </h2>
      {sum > 0 && (
        <>
          <div className="mt-4 flex h-3.5 gap-0.5" aria-hidden="true">
            {parts
              .filter((p) => p.value > 0)
              .map((p) => (
                <div
                  key={p.key}
                  title={`${p.label}: ${gb(p.value)} (${share(p.value)}%)`}
                  className={`${p.swatch} h-full min-w-1 rounded-[4px]`}
                  style={{ flexGrow: p.value, flexBasis: 0 }}
                />
              ))}
          </div>
          <dl className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-x-8 gap-y-4">
            {parts.map((p) => (
              <div key={p.key} className="flex gap-3">
                <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-[3px] ${p.swatch}`} aria-hidden="true" />
                <div>
                  <dt className="text-[15px] text-ink/70">{p.label}</dt>
                  <dd className="text-[24px] leading-tight font-bold tracking-[-0.02em]">
                    {gb(p.value)} <span className="text-[16px] font-semibold text-ink/70">{share(p.value)}%</span>
                  </dd>
                </div>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}

// The server tile: the panel's own status first, then how the visitor's
// connection to the server measured from their browser.
// Seconds until the given time, ticking once a second while it's ahead.
function useSecondsUntil(at: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (at <= Date.now()) return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= at) clearInterval(t);
    }, 1000);
    return () => clearInterval(t);
  }, [at]);
  return Math.max(0, Math.ceil((at - now) / 1000));
}

function ConnectionTile({
  serverStatus,
  quality,
  testing,
  limited,
  nextTestAt,
  onRetest,
}: {
  serverStatus: DashboardData["server_status"];
  quality: Quality | null;
  testing: boolean;
  limited: boolean;
  nextTestAt: number;
  onRetest: () => void;
}) {
  const wait = useSecondsUntil(nextTestAt);
  const serverDown = serverStatus !== "Online";
  const amber = "bg-[#d48a00]";
  const red = "bg-coral";
  const green = "bg-[#14845f]";

  let dot = serverDot[serverStatus] ?? "bg-ink/30";
  let title = serverDown ? serverStatus : "Running";
  let detail = serverDown ? "We're on it. Try again soon." : "No problems right now";
  let hint: string | null = null;

  if (!serverDown && testing && !quality) {
    detail = "Testing your connection...";
  } else if (!serverDown && limited && !testing) {
    detail = "Too many tests from your connection. The server is fine; try again in a minute.";
  } else if (!serverDown && quality) {
    const q = quality;
    const usual = `usually ${USUAL_PING}`;
    if (q.verdict === "good") {
      dot = green;
      detail = `No problems right now. Ping ${q.ping} ms.`;
    } else {
      hint = "This can also be your Wi-Fi or mobile network. Test again in a few minutes.";
      if (q.verdict === "slower") {
        dot = amber; title = "A bit slow";
        detail = `Ping ${q.ping} ms, ${usual}. Pages may take a little longer.`;
      } else if (q.verdict === "slow") {
        dot = red; title = "Slow right now";
        detail = `Ping ${q.ping} ms, ${usual}. Browsing and video will feel slow.`;
      } else if (q.verdict === "unstable") {
        dot = amber; title = "Unstable";
        detail = q.lost > 0
          ? `${q.lost} of ${q.sent} checks didn't come back, and ping jumps between ${q.low} and ${q.high} ms. Calls may stutter.`
          : `Ping jumps between ${q.low} and ${q.high} ms. Calls and games may stutter.`;
      } else {
        dot = red; title = "Losing data";
        detail = q.ping === null
          ? "None of our checks came back. You may be offline."
          : `${q.lost} of ${q.sent} checks didn't come back. Expect drops and buffering.`;
      }
    }
  }

  return (
    <div className="rounded-2xl bg-foam p-5" aria-live="polite">
      <dt className="text-[15px] text-ink/70">Server</dt>
      <dd className="mt-1 flex items-center gap-2 text-[22px] leading-tight font-bold">
        {testing && !serverDown ? (
          <Loader2 size={16} className="shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <span className="flex h-4 w-4 shrink-0 items-center justify-center" aria-hidden="true">
            <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />
          </span>
        )}
        {title}
      </dd>
      <dd className="mt-1 text-[15px]">{detail}</dd>
      {hint && <dd className="mt-2 text-[15px] text-ink/70">{hint}</dd>}
      {!serverDown && (quality || limited) && (
        <dd className="mt-3">
          <button
            type="button"
            onClick={onRetest}
            disabled={testing || wait > 0}
            className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-ink-deep underline underline-offset-4 hover:text-sea-deep focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-coral disabled:cursor-not-allowed disabled:text-ink/70 disabled:no-underline"
          >
            <RefreshCw size={14} aria-hidden="true" />
            {testing ? "Testing..." : wait > 0 ? `Test again in ${wait}s` : "Test again"}
          </button>
        </dd>
      )}
    </div>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────────

function UsageDashboardInner() {
  const [username, setUsername] = useState("");
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [errorModal, setErrorModal] = useState<ErrorModal>({ type: null, visible: false });
  const [displayData, setDisplayData] = useState<DashboardData | null>(null);
  const [secondsSinceCheck, setSecondsSinceCheck] = useState(0);
  const [lastCheckedTime, setLastCheckedTime] = useState<number | null>(null);
  const [displayedUsed, setDisplayedUsed] = useState(0);
  const [, setPreviousUsed] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [isLoadingCheck, setIsLoadingCheck] = useState(false);
  const searchParams = useSearchParams();
  // The private link the numbers on screen came from. Its code never goes in
  // the input: the input shows the name it belongs to, and Refresh reuses the link.
  const [linkKey, setLinkKey] = useState<string | null>(null);
  const animationRef = useRef<NodeJS.Timeout | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [quality, setQuality] = useState<Quality | null>(null);
  const [testing, setTesting] = useState(false);
  // When the next test may start: after the cooldown, or when the server's
  // limit lifts. limited says which.
  const [nextTestAt, setNextTestAt] = useState(0);
  const [limited, setLimited] = useState(false);
  const testRef = useRef<AbortController | null>(null);
  const testedAt = useRef(0);

  const testConnection = async () => {
    testRef.current?.abort();
    const ctl = new AbortController();
    testRef.current = ctl;
    setTesting(true);
    const result = await checkConnection(ctl.signal);
    if (ctl.signal.aborted) return;
    setTesting(false);
    if (result && "limited" in result) {
      setLimited(true);
      setNextTestAt(Date.now() + result.limited * 1000);
      return;
    }
    testedAt.current = Date.now();
    setLimited(false);
    setQuality(result);
    setNextTestAt(Date.now() + RETEST_AFTER_S * 1000);
  };

  useEffect(() => {
    if (!isSubmitted || !lastCheckedTime) return;
    const interval = setInterval(() => {
      setSecondsSinceCheck(Math.floor((Date.now() - lastCheckedTime) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [isSubmitted, lastCheckedTime]);

  useEffect(() => {
    return () => {
      if (animationRef.current) clearInterval(animationRef.current);
      testRef.current?.abort();
    };
  }, []);

  const shakeInput = () => {
    inputRef.current?.animate(
      [
        { transform: "translateX(0)" },
        { transform: "translateX(-6px)" },
        { transform: "translateX(6px)" },
        { transform: "translateX(-3px)" },
        { transform: "translateX(3px)" },
        { transform: "translateX(0)" },
      ],
      { duration: 350, easing: "ease-in-out" }
    );
  };

  const animateCounter = (target: number) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplayedUsed(target);
      return;
    }
    setIsAnimating(true);
    const steps = 55;
    const stepDuration = 1100 / steps;
    let step = 0;
    if (animationRef.current) clearInterval(animationRef.current);
    animationRef.current = setInterval(() => {
      step++;
      const p = step / steps;
      const ease = p < 0.5 ? 2 * p * p : -1 + (4 - 2 * p) * p;
      setDisplayedUsed(parseFloat((target * ease).toFixed(1)));
      if (step >= steps) {
        setDisplayedUsed(target);
        setPreviousUsed(target);
        setIsAnimating(false);
        if (animationRef.current) clearInterval(animationRef.current);
      }
    }, stepDuration);
  };

  // What a check looks up: the private link while the input still shows its
  // name, otherwise whatever was typed.
  const currentLookup = (): Lookup => {
    const typed = username.trim();
    if (linkKey && displayData && typed.toLowerCase() === displayData.username.toLowerCase()) {
      return { key: linkKey, viaLink: true };
    }
    return { key: typed, viaLink: false };
  };

  const checkUsage = async ({ key, viaLink }: Lookup = currentLookup()) => {
    // panel client names are case-sensitive, so send it as typed
    const target = key.trim();
    if (!target) { setHasError(true); shakeInput(); return; }

    setHasError(false);
    setIsLoadingCheck(true);

    const notFound = () => {
      setIsLoadingCheck(false);
      if (viaLink) {
        localStorage.removeItem(LINK_KEY);
        setLinkKey(null);
      }
      setErrorModal({ type: viaLink ? "link_not_found" : "not_found", visible: true });
    };

    try {
      const res = await api.get(`/external/getUsage/${encodeURIComponent(target)}`);
      const data = res.data;

      if (!data.success || !data.user) {
        notFound();
        return;
      }

      const apiUser = data.user;
      const isExpired = apiUser.expiry.remaining === "Expired";
      const isLimitExceeded =
        apiUser.quota.total !== null &&
        Number(apiUser.quota.totalUsed) >= Number(apiUser.quota.total);
      const derivedStatus = isExpired || isLimitExceeded ? "Inactive" : apiUser.status;

      const dashboardData: DashboardData = {
        username: apiUser.name,
        status: derivedStatus,
        download: Number(apiUser.quota.download),
        upload: Number(apiUser.quota.upload),
        remaining: apiUser.quota.total === null ? null : Number(apiUser.quota.total) - Number(apiUser.quota.totalUsed),
        total: apiUser.quota.total === null ? null : Number(apiUser.quota.total),
        used: Number(apiUser.quota.totalUsed),
        expiry_date: apiUser.expiry.timestamp
          ? new Date(apiUser.expiry.timestamp).toLocaleString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
              hour: "numeric",
              minute: "numeric",
              hour12: true,
            })
          : apiUser.expiry.date,
        expiry_remaining: apiUser.expiry.remaining,
        expiry_pending_duration: apiUser.expiry.pending_duration,
        server_status: data.serverStatus,
        last_checked: "just now",
        is_online: apiUser.isOnline === true,
        last_online: apiUser.lastOnline || null,
      };

      setDisplayData(dashboardData);
      setIsSubmitted(true);
      setSecondsSinceCheck(0);
      setLastCheckedTime(Date.now());
      setDisplayedUsed(0);
      setPreviousUsed(0);
      setIsLoadingCheck(false);
      setUsername(apiUser.name);
      // Old links carry the name itself; the server answers "name" for those.
      if (viaLink && data.lookup === "link") {
        setLinkKey(target);
        localStorage.setItem(LINK_KEY, target);
        localStorage.removeItem(NAME_KEY);
      } else {
        setLinkKey(null);
        localStorage.setItem(NAME_KEY, apiUser.name);
        localStorage.removeItem(LINK_KEY);
      }
      animateCounter(Number(apiUser.quota.totalUsed));
      if (Date.now() - testedAt.current > STALE_AFTER_MS && Date.now() >= nextTestAt) void testConnection();
    } catch (error: unknown) {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      if (status === 404) notFound();
      else {
        setIsLoadingCheck(false);
        setErrorModal({ type: status === 429 ? "rate_limit" : "server_error", visible: true });
      }
    }
  };

  // On arrival: a private link (?u=...) first, otherwise whatever this browser
  // checked last. Run just after mount, so the check starts from a rendered page.
  useEffect(() => {
    const timer = setTimeout(() => {
      const fromLink = (searchParams.get("u") || searchParams.get("user"))?.trim();
      if (fromLink) {
        // Keep the code out of the address bar and the browser history.
        window.history.replaceState(null, "", window.location.pathname);
        void checkUsage({ key: fromLink, viaLink: true });
        return;
      }
      const link = localStorage.getItem(LINK_KEY);
      const name = localStorage.getItem(NAME_KEY);
      if (link) void checkUsage({ key: link, viaLink: true });
      else if (name) {
        setUsername(name);
        void checkUsage({ key: name, viaLink: false });
      }
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Derived
  const isUnlimited = displayData?.total === null;
  const total = displayData?.total ?? 0;
  const isLimitExceeded = !!displayData && !isUnlimited && total > 0 && displayData.used >= total;
  // remaining counts down from the total while the used counter animates up
  const animatedLeft = displayData && !isUnlimited ? Math.max(total - displayedUsed, 0) : 0;
  const level = !displayData ? 0.55 : isUnlimited ? 1 : total > 0 ? Math.min(animatedLeft / total, 1) : 0;
  const isRefreshing = displayData && displayData.username.toLowerCase() === username.trim().toLowerCase();
  const note = displayData ? statusNote(displayData.status) : null;

  return (
    <section className="site-container pt-6 pb-16">
      <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
        <h1 className="text-[clamp(35px,5vw,64px)] leading-none font-bold tracking-[-0.04em]">How much is left?</h1>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            checkUsage();
          }}
          className="w-full max-w-[480px]"
        >
          <div className="flex gap-2">
            <label className="flex h-14 min-w-0 flex-1 items-center rounded-full bg-white pr-2 pl-5 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-coral">
              <span className="sr-only">Username</span>
              <input
                ref={inputRef}
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Your username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                aria-invalid={hasError}
                aria-describedby={hasError ? "username-error" : undefined}
                className="h-full w-full min-w-0 bg-transparent text-[18px] font-semibold text-ink-deep placeholder:text-ink/35 focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={isAnimating || isLoadingCheck}
              className="inline-flex h-14 shrink-0 items-center justify-center gap-2 rounded-full bg-coral px-6 text-[18px] font-bold text-coral-ink transition-colors hover:bg-[#ff7357] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoadingCheck ? <Loader2 size={18} className="animate-spin" /> : isRefreshing ? <RefreshCw size={17} /> : null}
              {isLoadingCheck ? "Checking" : isRefreshing ? "Refresh" : "Check"}
            </button>
          </div>
          {hasError && (
            <p id="username-error" className="mt-2 pl-5 text-[16px] font-semibold text-[#b3261e]">
              Enter your username first.
            </p>
          )}
        </form>
      </div>

      {/* Error dialog */}
      <AnimatePresence>
        {errorModal.visible && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-ink-deep/50 p-4"
            onClick={() => setErrorModal({ type: null, visible: false })}
          >
            <motion.div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="usage-error-title"
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="w-full max-w-sm rounded-3xl bg-white p-7 font-site text-ink-deep shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <AlertCircle size={28} className="mb-4 text-coral" />
              <h2 id="usage-error-title" className="text-[24px] leading-tight font-bold tracking-[-0.02em]">
                {errorModal.type === "not_found"
                  ? "We can't find that username"
                  : errorModal.type === "link_not_found"
                    ? "This link doesn't work anymore"
                    : errorModal.type === "rate_limit"
                      ? "Too many checks"
                      : "We can't reach the server"}
              </h2>
              <p className="mt-2 mb-6 text-[17px]">
                {errorModal.type === "not_found"
                  ? "Check the spelling against the name we sent you, then try again."
                  : errorModal.type === "link_not_found"
                    ? "Type your username instead, or ask the person who set up your account for a new link."
                    : errorModal.type === "rate_limit"
                    ? "Please wait a few minutes, then check again."
                    : "Check your internet connection and try again."}
              </p>
              <div className="flex gap-3">
                <button
                  autoFocus
                  onClick={() => {
                    setErrorModal({ type: null, visible: false });
                    if (errorModal.type === "not_found" || errorModal.type === "link_not_found") {
                      setUsername("");
                      setIsSubmitted(false);
                      setDisplayData(null);
                      inputRef.current?.focus();
                    } else checkUsage();
                  }}
                  className="h-12 flex-1 rounded-full bg-coral text-[17px] font-bold text-coral-ink hover:bg-[#ff7357]"
                >
                  {errorModal.type === "not_found" ? "Try again" : errorModal.type === "link_not_found" ? "Type my username" : "Retry"}
                </button>
                <button
                  onClick={() => setErrorModal({ type: null, visible: false })}
                  className="h-12 flex-1 rounded-full bg-foam text-[17px] font-bold text-ink hover:bg-sky"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Result card */}
      <div aria-busy={isLoadingCheck} className="mt-7 overflow-hidden rounded-[28px] bg-white">
        {isSubmitted && displayData ? (
          <div className="p-6 sm:p-10">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
              <p className="flex items-center gap-2.5 text-[19px] font-bold">
                <span className={`h-3 w-3 shrink-0 rounded-full ${displayData.is_online ? "bg-[#14845f] motion-safe:animate-pulse" : "bg-ink/30"}`} />
                {displayData.is_online ? (
                  `${displayData.username} is online`
                ) : (
                  <span
                    title={
                      displayData.last_online && displayData.last_online > 0
                        ? new Date(displayData.last_online).toLocaleString("en-GB")
                        : undefined
                    }
                  >
                    {displayData.last_online && displayData.last_online > 0
                      ? `${displayData.username} was last online ${formatLastOnline(displayData.last_online)}`
                      : `${displayData.username} hasn't connected yet`}
                  </span>
                )}
              </p>
              <p className="text-[15px] text-ink/70">Checked {formatLastChecked(secondsSinceCheck)}</p>
            </div>

            {note && <p className="mt-5 rounded-2xl bg-[#ffe3dc] px-4 py-3 font-semibold text-coral-ink">{note}</p>}

            <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <div className="min-w-0">
                <p
                  className={`text-[clamp(60px,9vw,120px)] leading-[0.85] font-bold tracking-[-0.06em] whitespace-nowrap ${
                    isLimitExceeded ? "text-[#b3261e]" : ""
                  }`}
                >
                  {isUnlimited ? "Unlimited" : gb(animatedLeft)}
                </p>
                <p className="mt-3 text-[22px] leading-snug font-semibold">
                  {isUnlimited ? "no data limit" : `left of ${gb(total)}`}
                </p>

                {!isUnlimited && total > 0 && (
                  <div className="mt-8">
                    {/* The boat sails along the bar: as far as it goes, that's what is left. */}
                    <div className="relative h-14">
                      <div className="absolute bottom-0 w-[68px] -translate-x-1/2" style={{ left: `${Math.min(Math.max(level * 100, 5), 95)}%` }}>
                        <Boat className="w-full" />
                      </div>
                    </div>
                    <div
                      role="meter"
                      aria-label="Data left"
                      aria-valuemin={0}
                      aria-valuemax={total}
                      aria-valuenow={Number(animatedLeft.toFixed(1))}
                      aria-valuetext={`${gb(animatedLeft)} left of ${gb(total)}`}
                      className="h-4 overflow-hidden rounded-full bg-foam"
                    >
                      <div
                        className={`h-full rounded-full ${level < 0.1 ? "bg-coral" : "bg-sea"}`}
                        style={{ width: `${Math.max(level * 100, level > 0 ? 2 : 0)}%` }}
                      />
                    </div>
                    <div className="mt-2 flex justify-between text-[15px] text-ink/70">
                      <span>{gb(displayData.used)} used</span>
                      <span>{gb(total)}</span>
                    </div>
                  </div>
                )}
              </div>

              <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3 lg:grid-cols-1">
                <div className="rounded-2xl bg-foam p-5">
                  <dt className="text-[15px] text-ink/70">Plan</dt>
                  {displayData.expiry_pending_duration ? (
                    <>
                      <dd className="mt-1 text-[22px] leading-tight font-bold">{displayData.expiry_pending_duration}</dd>
                      <dd className="mt-1 text-[15px]">Starts when you first connect</dd>
                    </>
                  ) : displayData.expiry_remaining === "Expired" ? (
                    <>
                      <dd className="mt-1 text-[22px] leading-tight font-bold text-[#b3261e]">Ended</dd>
                      {displayData.expiry_date && <dd className="mt-1 text-[15px]">{fullDate(displayData.expiry_date)}</dd>}
                    </>
                  ) : displayData.expiry_date && displayData.expiry_remaining && displayData.expiry_remaining !== "N/A" ? (
                    <>
                      <dd className="mt-1 text-[22px] leading-tight font-bold">Ends in {displayData.expiry_remaining}</dd>
                      <dd className="mt-1 text-[15px]">{fullDate(displayData.expiry_date)}</dd>
                    </>
                  ) : (
                    <dd className="mt-1 text-[22px] leading-tight font-bold">No end date</dd>
                  )}
                </div>
                <ConnectionTile
                  serverStatus={displayData.server_status}
                  quality={quality}
                  testing={testing}
                  limited={limited}
                  nextTestAt={nextTestAt}
                  onRetest={testConnection}
                />
              </dl>
            </div>

            <DataBreakdown download={displayData.download} upload={displayData.upload} />
          </div>
        ) : (
          <div className="flex flex-wrap">
            <div className={`flex-[1_1_320px] p-6 sm:p-10 ${isLoadingCheck ? "animate-pulse" : ""}`}>
              <p className="text-[clamp(28px,3.4vw,40px)] leading-tight font-bold tracking-[-0.03em]">
                {isLoadingCheck ? "Checking your account..." : "Your data shows up here"}
              </p>
              <p className="mt-4 max-w-[380px] text-[19px] leading-relaxed">
                Type the username we sent you, or open the private link from our message. This page remembers you next time.
              </p>
            </div>
            <div className="relative min-h-[220px] flex-[1_1_320px] overflow-hidden bg-foam sm:min-h-[260px]">
              <div className="absolute inset-x-0 bottom-0 h-[45%] bg-sea">
                <WaveEdge className="absolute bottom-[calc(100%-1px)] left-0 h-3.5 w-full" />
                <Boat className="absolute bottom-[calc(100%-18px)] left-[30%] w-[120px]" />
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <div className="rounded-3xl bg-white/60 p-6">
          <p className="text-[18px] font-bold">Need more data?</p>
          <p className="mt-1 text-[17px]">{helpLine} Your link and username stay the same.</p>
        </div>
        <div className="rounded-3xl bg-white/60 p-6">
          <p className="text-[18px] font-bold">Connected but nothing loads?</p>
          <p className="mt-1 text-[17px]">Turn the VPN off and on again, or restart your Wi-Fi router or device. Then check here that your plan is still active.</p>
        </div>
      </div>
    </section>
  );
}

// useSearchParams() needs a Suspense boundary, or `next build` fails to prerender the page
export default function UsageDashboard() {
  return (
    <Suspense fallback={null}>
      <UsageDashboardInner />
    </Suspense>
  );
}
