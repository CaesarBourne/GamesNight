"use client";

import { useEffect, useState } from "react";

/** `fetch` that gives up after `ms` instead of hanging forever on a flaky phone connection. */
export async function fetchWithTimeout(input: string, init: RequestInit = {}, ms = 10000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(input, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Client-side navigation with a safety net: if the soft navigation hasn't
 * left this page after a few seconds (slow RSC fetch, stale service worker…),
 * fall back to a full page load so the user is never stuck.
 */
export function go(router: { push: (href: string) => void }, href: string, fallbackMs = 4000) {
  const from = window.location.pathname;
  const started = Date.now();
  router.push(href);
  // Watch until the page changes; only if it never does, force a full load.
  const watch = setInterval(() => {
    if (window.location.pathname !== from) return clearInterval(watch);
    if (Date.now() - started >= fallbackMs) {
      clearInterval(watch);
      window.location.assign(href);
    }
  }, 150);
}

/**
 * A "busy" flag for buttons that kick off a request + navigation. It can never
 * get stuck: it resets when the screen is hidden or comes back (Next keeps
 * page state on back/forward), when the page is restored from the back/forward
 * cache, and after `maxMs` as a last resort.
 */
export function useBusy(maxMs = 15000) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => setBusy(false), maxMs);
    return () => clearTimeout(t);
  }, [busy, maxMs]);

  useEffect(() => {
    const reset = () => setBusy(false);
    const onVisible = () => {
      if (document.visibilityState === "visible") reset();
    };
    window.addEventListener("pageshow", reset);
    window.addEventListener("popstate", reset);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("pageshow", reset);
      window.removeEventListener("popstate", reset);
      document.removeEventListener("visibilitychange", onVisible);
      reset(); // screen hidden/unmounted (e.g. navigated away): come back un-busy
    };
  }, []);

  return [busy, setBusy] as const;
}
