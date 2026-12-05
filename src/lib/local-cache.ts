"use client";

import { fetchWithTimeout } from "./net";

/**
 * Network-first JSON fetch that mirrors the last good response into
 * localStorage, so games keep working offline (on top of the service worker).
 */
export async function fetchWithLocalCache<T>(
  url: string,
  key: string,
): Promise<{ data: T | null; offline: boolean }> {
  try {
    const res = await fetchWithTimeout(url, { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as T;
    writeLocal(key, data);
    return { data, offline: false };
  } catch {
    return { data: readLocal<T>(key), offline: true };
  }
}

export function readLocal<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(`gn:${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(`gn:${key}`, JSON.stringify(value));
  } catch {
    /* storage full or disabled — ignore */
  }
}
