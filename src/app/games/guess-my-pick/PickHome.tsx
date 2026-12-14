"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PickLogo } from "@/components/PickLogo";
import { SoundToggle } from "@/components/SoundToggle";
import { QUESTION_LIMITS, type Config } from "@/games/guess-my-pick/engine";
import { readLocal, writeLocal } from "@/lib/local-cache";
import { fetchWithTimeout, go, useBusy } from "@/lib/net";
import { saveTokens } from "./usePickMatch";

const field =
  "min-w-0 rounded-2xl border border-white/15 bg-white/5 px-4 py-3 outline-none focus:border-pink-400";
const chip = (on: boolean) =>
  `rounded-2xl border px-3 py-2.5 text-sm font-semibold transition ${
    on ? "border-pink-300 bg-pink-400/15 text-pink-100" : "border-white/10 bg-white/5 text-white/70 hover:bg-white/10"
  }`;

type Saved = { name: string; name2: string; config: Config; where: "online" | "local" };
const DEFAULTS: Saved = {
  name: "",
  name2: "",
  config: { questions: 20, bestOf: 1, showKind: true },
  where: "online",
};

export function PickHome() {
  const router = useRouter();
  const [s, setS] = useState<Saved>(DEFAULTS);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useBusy();
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await Promise.resolve();
      const saved = readLocal<Saved>("pick:setup");
      if (cancelled || !saved) return;
      setS({ ...DEFAULTS, ...saved, config: { ...DEFAULTS.config, ...saved.config } });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const set = (patch: Partial<Saved>) => setS((x) => ({ ...x, ...patch }));
  const setConfig = (patch: Partial<Config>) => setS((x) => ({ ...x, config: { ...x.config, ...patch } }));

  async function create() {
    setError("");
    if (!s.name.trim()) return setError("Enter your name.");
    if (s.where === "local" && !s.name2.trim()) return setError("Enter the second player's name.");
    setBusy(true);
    writeLocal("pick:setup", s);
    try {
      const res = await fetchWithTimeout("/api/pick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: s.config,
          names: { A: s.name, B: s.where === "local" ? s.name2 : undefined },
          local: s.where === "local",
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Couldn't create the match.");
      saveTokens(body.code, { A: body.tokens.A, ...(body.tokens.B ? { B: body.tokens.B } : {}) });
      go(router, `/games/guess-my-pick/m/${body.code}${s.where === "online" ? "?invite=1" : ""}`);
    } catch (e) {
      const err = e as Error;
      setError(err.name === "AbortError" || !err.message ? "Couldn't create the match — check your connection and try again." : err.message);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-7 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      <header className="flex items-center justify-between">
        <Link href="/" className="text-white/60 hover:text-white">
          ← Games
        </Link>
        <h1 className="flex items-center gap-1.5 text-lg font-bold">
          <PickLogo className="size-6" /> Guess My Pick
        </h1>
        <SoundToggle />
      </header>

      <div className="-mt-2 flex flex-col items-center gap-2 text-center">
        <p className="text-sm uppercase tracking-[0.3em] text-pink-300/80">Mind-reading challenge</p>
        <p className="text-white/60">
          You each secretly pick a <b className="text-white">celebrity</b>, <b className="text-white">fictional character</b>{" "}
          or <b className="text-white">famous person</b>. Take turns asking yes/no questions — first to name the other&apos;s
          pick wins. Your pick never shows on their screen. 🤫
        </p>
      </div>

      <section className="grid grid-cols-2 gap-2">
        {(["online", "local"] as const).map((w) => (
          <button key={w} onClick={() => set({ where: w })} className={chip(s.where === w)}>
            {w === "online" ? "🌐 Two phones" : "📱 Pass & play"}
          </button>
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <input value={s.name} onChange={(e) => set({ name: e.target.value })} placeholder="Your name" maxLength={24} className={field} />
        {s.where === "local" && (
          <input value={s.name2} onChange={(e) => set({ name2: e.target.value })} placeholder="Your partner" maxLength={24} className={field} />
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Questions each</h2>
        <div className="grid grid-cols-4 gap-2">
          {QUESTION_LIMITS.map((q) => (
            <button key={q} onClick={() => setConfig({ questions: q })} className={chip(s.config.questions === q)}>
              {q}
            </button>
          ))}
        </div>
        <p className="text-xs text-white/40">Guesses count too — and your last turn has to be a guess.</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Starting clue</h2>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setConfig({ showKind: true })} className={chip(s.config.showKind)}>
            🌟 Show the type
            <span className="block text-[10px] font-normal opacity-70">celebrity / character / figure</span>
          </button>
          <button onClick={() => setConfig({ showKind: false })} className={chip(!s.config.showKind)}>
            🕶️ No clues
            <span className="block text-[10px] font-normal opacity-70">harder</span>
          </button>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Format</h2>
        <div className="grid grid-cols-2 gap-2">
          {([1, 3] as const).map((b) => (
            <button key={b} onClick={() => setConfig({ bestOf: b })} className={chip(s.config.bestOf === b)}>
              {b === 1 ? "⚡ One round" : "🏆 Best of three"}
            </button>
          ))}
        </div>
      </section>

      {error && <p className="text-sm text-rose-300">{error}</p>}
      <button
        onClick={create}
        disabled={busy}
        className="rounded-2xl bg-gradient-to-r from-pink-500 to-violet-600 py-4 text-lg font-black shadow-lg shadow-pink-900/40 transition hover:brightness-110 disabled:opacity-50"
      >
        {busy ? "Setting up…" : s.where === "online" ? "Create match & invite 📲" : "Start on this phone 🔮"}
      </button>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const c = code.trim().toUpperCase();
          if (c.length >= 4) go(router, `/games/guess-my-pick/m/${c}`);
        }}
        className="flex gap-2 border-t border-white/10 pt-5"
      >
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Got a code?"
          maxLength={8}
          autoCapitalize="characters"
          className={`${field} flex-1 font-mono tracking-[0.3em]`}
        />
        <button className="rounded-2xl border border-pink-300/40 px-5 font-semibold hover:bg-pink-400/10">Join</button>
      </form>
    </main>
  );
}
