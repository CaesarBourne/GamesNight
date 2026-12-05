"use client";

import Link from "next/link";
import { HiLoLogo } from "@/components/HiLoLogo";
import { SoundToggle } from "@/components/SoundToggle";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PRESETS, SHOT_CLOCKS, TIME_LIMITS, type Config } from "@/games/higher-or-lower/engine";
import { readLocal, writeLocal } from "@/lib/local-cache";
import { fetchWithTimeout, go, useBusy } from "@/lib/net";
import { saveTokens } from "./useMatch";

const field =
  "min-w-0 rounded-2xl border border-white/15 bg-white/5 px-4 py-3 outline-none focus:border-cyan-400";
const chip = (on: boolean) =>
  `rounded-2xl border px-3 py-2.5 text-sm font-semibold transition ${
    on ? "border-cyan-300 bg-cyan-400/15 text-cyan-100" : "border-white/10 bg-white/5 text-white/70 hover:bg-white/10"
  }`;

const limitLabel = (s: number | null) => (s === null ? "No limit" : s < 60 ? `${s}s` : `${s / 60} min`);

type Saved = { name: string; name2: string; config: Config; where: "online" | "local" };
const DEFAULTS: Saved = {
  name: "",
  name2: "",
  config: { mode: "duel", min: 1, max: 100, timeLimit: null, shotClock: 15, bestOf: 1 },
  where: "online",
};

export function HiLoHome() {
  const router = useRouter();
  const [s, setS] = useState<Saved>(DEFAULTS);
  const [custom, setCustom] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useBusy();
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await Promise.resolve();
      const saved = readLocal<Saved>("hilo:setup");
      if (cancelled || !saved) return;
      setS({ ...DEFAULTS, ...saved, config: { ...DEFAULTS.config, ...saved.config } });
      setCustom(!PRESETS.some((p) => p.min === saved.config?.min && p.max === saved.config?.max));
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
    if (!(s.config.max > s.config.min)) return setError("Max must be bigger than min.");
    setBusy(true);
    writeLocal("hilo:setup", s);
    try {
      const res = await fetchWithTimeout("/api/hilo", {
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
      go(router, `/games/higher-or-lower/m/${body.code}${s.where === "online" ? "?invite=1" : ""}`);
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
          <HiLoLogo className="size-6" /> Higher or Lower
        </h1>
        <SoundToggle />
      </header>

      <p className="-mt-2 text-center text-white/60">
        Pick a secret number. The game only ever says <b className="text-cyan-300">higher</b> or{" "}
        <b className="text-orange-300">lower</b>.
      </p>

      <section className="grid grid-cols-2 gap-2">
        {(
          [
            ["duel", "⚔️ Duel", "One guess each, back and forth. First to crack it wins."],
            ["attack", "⏱️ Time Attack", "Take turns hunting. Fewest guesses wins."],
          ] as const
        ).map(([m, label, desc]) => (
          <button key={m} onClick={() => setConfig({ mode: m })} className={`${chip(s.config.mode === m)} text-left`}>
            <span className="block text-base">{label}</span>
            <span className="block text-xs font-normal opacity-70">{desc}</span>
          </button>
        ))}
      </section>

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
          <input value={s.name2} onChange={(e) => set({ name2: e.target.value })} placeholder="Second player" maxLength={24} className={field} />
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Range</h2>
        <div className="grid grid-cols-4 gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              onClick={() => {
                setCustom(false);
                setConfig({ min: p.min, max: p.max });
              }}
              className={chip(!custom && s.config.min === p.min && s.config.max === p.max)}
            >
              {p.label}
              <span className="block text-[10px] font-normal opacity-70">
                {p.min}–{p.max.toLocaleString()}
              </span>
            </button>
          ))}
          <button onClick={() => setCustom(true)} className={chip(custom)}>
            Custom
            <span className="block text-[10px] font-normal opacity-70">your call</span>
          </button>
        </div>
        {custom && (
          <div className="grid grid-cols-2 gap-2">
            {(["min", "max"] as const).map((k) => (
              <label key={k} className="flex flex-col gap-1 text-xs text-white/50">
                {k === "min" ? "Minimum" : "Maximum"}
                <input
                  type="number"
                  inputMode="numeric"
                  value={Number.isFinite(s.config[k]) ? s.config[k] : ""}
                  onChange={(e) => setConfig({ [k]: Math.trunc(Number(e.target.value)) })}
                  className={`${field} text-base text-white`}
                />
              </label>
            ))}
          </div>
        )}
      </section>

      {s.config.mode === "duel" ? (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Shot clock per guess</h2>
          <div className="grid grid-cols-4 gap-2">
            {SHOT_CLOCKS.map((t) => (
              <button key={t} onClick={() => setConfig({ shotClock: t })} className={chip(s.config.shotClock === t)}>
                {t}s
              </button>
            ))}
          </div>
          <p className="text-xs text-white/40">Run out of time and you lose that guess.</p>
        </section>
      ) : (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Time per guessing turn</h2>
          <div className="grid grid-cols-5 gap-2">
            {TIME_LIMITS.map((t) => (
              <button key={String(t)} onClick={() => setConfig({ timeLimit: t })} className={chip(s.config.timeLimit === t)}>
                {limitLabel(t)}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Format</h2>
        <div className="grid grid-cols-2 gap-2">
          {([1, 3] as const).map((b) => (
            <button key={b} onClick={() => setConfig({ bestOf: b })} className={chip(s.config.bestOf === b)}>
              {b === 1 ? "⚡ One round" : "🏆 Best of three"}
            </button>
          ))}
        </div>
        <p className="text-xs text-white/40">
          {s.config.mode === "duel"
            ? "A round = one duel. The first guesser swaps each round."
            : "A round = you both pick and both guess once."}
        </p>
      </section>

      {error && <p className="text-sm text-rose-300">{error}</p>}
      <button
        onClick={create}
        disabled={busy}
        className="rounded-2xl bg-gradient-to-r from-cyan-500 to-violet-600 py-4 text-lg font-black shadow-lg shadow-cyan-900/40 transition hover:brightness-110 disabled:opacity-50"
      >
        {busy ? "Setting up…" : s.where === "online" ? "Create match & invite 📲" : "Start on this phone ⚡"}
      </button>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const c = code.trim().toUpperCase();
          if (c.length >= 4) go(router, `/games/higher-or-lower/m/${c}`);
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
        <button className="rounded-2xl border border-cyan-300/40 px-5 font-semibold hover:bg-cyan-400/10">Join</button>
      </form>
    </main>
  );
}
