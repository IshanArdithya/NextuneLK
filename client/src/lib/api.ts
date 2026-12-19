import axios, { AxiosError } from "axios";

// The browser calls the API on its own origin (/api), which the deployment's
// reverse proxy, or Next's rewrite in development, forwards to the Go server.
// That keeps the session cookie first-party and lets axios send the CSRF
// token from the XSRF-TOKEN cookie automatically.
const api = axios.create({
  baseURL: `${process.env.NEXT_PUBLIC_API_BASE_URL ?? ""}/api`,
  withCredentials: true,
  headers: { Accept: "application/json" },
});

export type ApiEnvelope<T> = {
  success: boolean;
  msg?: string;
  obj?: T;
  code?: string;
  errors?: Record<string, string[]>;
};

/** The message to show for a failed request. */
export function apiError(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (error instanceof AxiosError) {
    const data = error.response?.data as ApiEnvelope<unknown> | undefined;
    if (data?.msg) return data.msg;
    if (!error.response) return "Could not reach the server. Check your connection.";
  }

  return fallback;
}

/** Field errors from a 422 response, keyed by field path. */
export function fieldErrors(error: unknown): Record<string, string[]> {
  if (error instanceof AxiosError) {
    return (error.response?.data as ApiEnvelope<unknown> | undefined)?.errors ?? {};
  }

  return {};
}

export function isUnauthenticated(error: unknown): boolean {
  return error instanceof AxiosError && error.response?.status === 401;
}

export function needsSetup(error: unknown): boolean {
  return error instanceof AxiosError && (error.response?.data as ApiEnvelope<unknown> | undefined)?.code === "SETUP_REQUIRED";
}

export default api;
