"use client";

import { useEffect } from "react";

/** Registers the offline service worker (production only — it fights with dev hot reload). */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch((err) => console.warn("SW registration failed", err));
  }, []);
  return null;
}
