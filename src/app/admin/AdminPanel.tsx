"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { GAMES } from "@/games/registry";
import { KINDS, LEVELS, type Kind, type Level, type Prompt } from "@/games/truth-or-dare/types";
import { RoomManager } from "./RoomManager";

const CONTENT_GAMES = GAMES.filter((g) => g.hasPrompts);

const input =
  "rounded-xl border border-white/15 bg-white/5 px-3 py-2 outline-none focus:border-violet-400";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export function AdminPanel() {
  const [admin, setAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    api<{ admin: boolean }>("/api/admin/session")
      .then((r) => setAdmin(r.admin))
      .catch(() => setAdmin(false));
  }, []);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 py-6">
      <header className="flex items-center justify-between">
        <Link href="/" className="text-white/60 hover:text-white">
          ← Games
        </Link>
        <h1 className="text-lg font-bold">⚙️ Admin</h1>
        {admin ? (
          <button
            onClick={() => api("/api/admin/session", { method: "DELETE" }).then(() => setAdmin(false))}
            className="text-sm text-white/60 hover:text-white"
          >
            Log out
          </button>
        ) : (
          <span className="w-14" />
        )}
      </header>
      {admin === null ? (
        <p className="m-auto animate-pulse text-white/60">Loading…</p>
      ) : admin ? (
        <AdminTabs />
      ) : (
        <Login onSuccess={() => setAdmin(true)} />
      )}
    </main>
  );
}

function AdminTabs() {
  const [tab, setTab] = useState<"cards" | "rooms">("cards");
  return (
    <>
      <nav className="grid grid-cols-2 gap-1 rounded-2xl bg-white/5 p-1">
        {(
          [
            ["cards", "🃏 Cards"],
            ["rooms", "🌐 Rooms"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`rounded-xl py-2 font-semibold transition ${
              tab === id ? "bg-violet-600 text-white" : "text-white/60 hover:bg-white/10"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === "cards" ? <PromptManager /> : <RoomManager />}
    </>
  );
}

function Login({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className="m-auto flex w-full max-w-sm flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        try {
          await api("/api/admin/session", { method: "POST", body: JSON.stringify({ password }) });
          onSuccess();
        } catch (err) {
          setError((err as Error).message);
        }
      }}
    >
      <h2 className="text-center text-xl font-semibold">Admin login</h2>
      <input
        type="password"
        autoFocus
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Password"
        className={input}
      />
      {error && <p className="text-sm text-rose-400">{error}</p>}
      <button className="rounded-xl bg-violet-600 py-2.5 font-semibold hover:bg-violet-500">
        Log in
      </button>
    </form>
  );
}

function PromptManager() {
  const [game, setGame] = useState(CONTENT_GAMES[0]?.slug ?? "");
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [error, setError] = useState("");
  const [filterKind, setFilterKind] = useState<Kind | "all">("all");
  const [filterLevel, setFilterLevel] = useState<Level | "all">("all");
  const [filterCategory, setFilterCategory] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    api<{ prompts: Prompt[] }>(`/api/prompts/${game}`)
      .then((r) => !cancelled && setPrompts(r.prompts))
      .catch((err: Error) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [game]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prompts.filter(
      (p) =>
        (filterKind === "all" || p.kind === filterKind) &&
        (filterLevel === "all" || p.level === filterLevel) &&
        (filterCategory === "all" || p.category === filterCategory) &&
        (!q || p.text.toLowerCase().includes(q)),
    );
  }, [prompts, filterKind, filterLevel, filterCategory, search]);

  const categories = useMemo(
    () => [...new Set(prompts.map((p) => p.category).filter(Boolean))].sort(),
    [prompts],
  );

  const stats = useMemo(() => {
    const s: Record<string, number> = {};
    for (const p of prompts) s[`${p.kind}-${p.level}`] = (s[`${p.kind}-${p.level}`] ?? 0) + 1;
    return s;
  }, [prompts]);

  return (
    <div className="flex flex-col gap-6">
      {CONTENT_GAMES.length > 1 && (
        <select value={game} onChange={(e) => setGame(e.target.value)} className={input}>
          {CONTENT_GAMES.map((g) => (
            <option key={g.slug} value={g.slug}>
              {g.name}
            </option>
          ))}
        </select>
      )}

      <div className="grid grid-cols-2 gap-2 text-center text-sm sm:grid-cols-4">
        {KINDS.flatMap((k) =>
          LEVELS.map((l) => (
            <div key={`${k}-${l}`} className="rounded-xl bg-white/5 p-3">
              <div className="text-2xl font-bold">{stats[`${k}-${l}`] ?? 0}</div>
              <div className="capitalize text-white/50">
                {l === "hot" ? "🔥" : "😇"} {k}s
              </div>
            </div>
          )),
        )}
      </div>

      <datalist id="categories">
        {categories.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>

      <AddForm
        game={game}
        onAdded={(created) => setPrompts((p) => [...created, ...p])}
      />

      {error && <p className="text-sm text-rose-400">{error}</p>}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search…"
            className={`${input} min-w-0 flex-1`}
          />
          <select
            value={filterKind}
            onChange={(e) => setFilterKind(e.target.value as Kind | "all")}
            className={input}
          >
            <option value="all">All kinds</option>
            <option value="truth">Truths</option>
            <option value="dare">Dares</option>
          </select>
          <select
            value={filterLevel}
            onChange={(e) => setFilterLevel(e.target.value as Level | "all")}
            className={input}
          >
            <option value="all">All levels</option>
            <option value="normal">Normal</option>
            <option value="hot">Hot</option>
          </select>
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className={input}
          >
            <option value="all">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <p className="text-sm text-white/50">
          {visible.length} of {prompts.length}
        </p>
        <ul className="flex flex-col gap-2">
          {visible.map((p) => (
            <PromptRow
              key={p.id}
              prompt={p}
              onChange={(u) => setPrompts((all) => all.map((x) => (x.id === u.id ? u : x)))}
              onDelete={() => setPrompts((all) => all.filter((x) => x.id !== p.id))}
              onError={setError}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}

function Toggle<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex rounded-xl bg-white/5 p-1">
      {options.map((o) => (
        <button
          type="button"
          key={o}
          onClick={() => onChange(o)}
          className={`flex-1 rounded-lg px-4 py-1.5 text-sm capitalize transition ${
            value === o
              ? o === "hot" || o === "dare"
                ? "bg-rose-600"
                : "bg-violet-600"
              : "text-white/60 hover:text-white"
          }`}
        >
          {o === "hot" ? "🔥 hot" : o === "normal" ? "😇 normal" : o}
        </button>
      ))}
    </div>
  );
}

function AddForm({ game, onAdded }: { game: string; onAdded: (p: Prompt[]) => void }) {
  const [kind, setKind] = useState<Kind>("truth");
  const [level, setLevel] = useState<Level>("normal");
  const [category, setCategory] = useState("");
  const [emoji, setEmoji] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const lines = text.split("\n").map((t) => t.trim()).filter(Boolean);

  return (
    <form
      className="flex flex-col gap-3 rounded-3xl border border-white/10 bg-white/5 p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!lines.length) return;
        setBusy(true);
        setMsg("");
        try {
          const r = await api<{ prompts: Prompt[] }>("/api/admin/prompts", {
            method: "POST",
            body: JSON.stringify({ game, kind, level, category, emoji, texts: lines }),
          });
          onAdded(r.prompts);
          setText("");
          setMsg(`Added ${r.prompts.length}`);
        } catch (err) {
          setMsg((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 className="font-semibold">Add truths & dares</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <Toggle options={KINDS} value={kind} onChange={setKind} />
        <Toggle options={LEVELS} value={level} onChange={setLevel} />
      </div>
      <div className="flex gap-2">
        <input
          value={emoji}
          onChange={(e) => setEmoji(e.target.value)}
          placeholder="😈"
          aria-label="Emoji"
          maxLength={16}
          className={`${input} w-16 text-center text-xl`}
        />
        <input
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="Category (e.g. Flirting)"
          list="categories"
          maxLength={40}
          className={`${input} min-w-0 flex-1`}
        />
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        placeholder={`One per line — the emoji & category apply to all of them.\nUse {player} to insert another player's name.`}
        className={`${input} resize-y`}
      />
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-white/50">{msg}</span>
        <button
          disabled={busy || !lines.length}
          className="rounded-xl bg-rose-600 px-5 py-2 font-semibold hover:bg-rose-500 disabled:opacity-40"
        >
          {busy ? "Saving…" : `Add ${lines.length || ""} ${kind}${lines.length === 1 ? "" : "s"}`}
        </button>
      </div>
    </form>
  );
}

function PromptRow({
  prompt,
  onChange,
  onDelete,
  onError,
}: {
  prompt: Prompt;
  onChange: (p: Prompt) => void;
  onDelete: () => void;
  onError: (m: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ text: prompt.text, emoji: prompt.emoji, category: prompt.category });

  async function patch(body: Partial<Prompt>) {
    try {
      const r = await api<{ prompt: Prompt }>(`/api/admin/prompts/${prompt.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      onChange(r.prompt);
      return true;
    } catch (err) {
      onError((err as Error).message);
      return false;
    }
  }

  const badge = "rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize";

  return (
    <li
      className={`flex flex-col gap-2 rounded-2xl border-l-4 bg-white/5 p-4 ${
        prompt.kind === "truth" ? "border-rose-500" : "border-emerald-500"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          title="Switch truth/dare"
          onClick={() => patch({ kind: prompt.kind === "truth" ? "dare" : "truth" })}
          className={`${badge} ${prompt.kind === "truth" ? "bg-rose-500/25 text-rose-200" : "bg-emerald-500/25 text-emerald-200"}`}
        >
          {prompt.kind}
        </button>
        <button
          title="Switch normal/hot"
          onClick={() => patch({ level: prompt.level === "hot" ? "normal" : "hot" })}
          className={`${badge} ${prompt.level === "hot" ? "bg-orange-500/25 text-orange-200" : "bg-violet-500/25 text-violet-200"}`}
        >
          {prompt.level === "hot" ? "🔥 hot" : "😇 normal"}
        </button>
        {prompt.category && (
          <span className="text-xs uppercase tracking-wider text-white/40">{prompt.category}</span>
        )}
        <span className="ml-auto flex gap-3 text-sm text-white/50">
          <button
            onClick={() => {
              setDraft({ text: prompt.text, emoji: prompt.emoji, category: prompt.category });
              setEditing((e) => !e);
            }}
            className="hover:text-white"
          >
            {editing ? "Cancel" : "Edit"}
          </button>
          <button
            onClick={async () => {
              if (!confirm("Delete this card?")) return;
              try {
                await api(`/api/admin/prompts/${prompt.id}`, { method: "DELETE" });
                onDelete();
              } catch (err) {
                onError((err as Error).message);
              }
            }}
            className="hover:text-rose-400"
          >
            Delete
          </button>
        </span>
      </div>
      {editing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await patch(draft)) setEditing(false);
          }}
        >
          <div className="flex gap-2">
            <input
              value={draft.emoji}
              onChange={(e) => setDraft({ ...draft, emoji: e.target.value })}
              aria-label="Emoji"
              maxLength={16}
              className={`${input} w-16 text-center text-xl`}
            />
            <input
              value={draft.category}
              onChange={(e) => setDraft({ ...draft, category: e.target.value })}
              placeholder="Category"
              list="categories"
              maxLength={40}
              className={`${input} min-w-0 flex-1`}
            />
          </div>
          <textarea
            value={draft.text}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            rows={2}
            className={`${input} resize-y`}
          />
          <button className="self-end rounded-xl bg-rose-600 px-4 py-2 font-semibold">Save</button>
        </form>
      ) : (
        <p className="flex gap-3">
          <span className="text-2xl leading-none">{prompt.emoji}</span>
          <span>{prompt.text}</span>
        </p>
      )}
    </li>
  );
}
