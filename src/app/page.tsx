import Link from "next/link";
import { GAMES } from "@/games/registry";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-5 py-10">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-black tracking-tight">
            Games <span className="bg-gradient-to-r from-violet-400 to-rose-400 bg-clip-text text-transparent">Night</span>
          </h1>
          <p className="mt-1 text-white/60">Pick a game and let the fun begin.</p>
        </div>
        <Link
          href="/admin"
          className="rounded-full border border-white/15 px-4 py-2 text-sm text-white/70 hover:bg-white/10"
        >
          Admin
        </Link>
      </header>

      <ul className="grid gap-4 sm:grid-cols-2">
        {GAMES.map((game) => (
          <li key={game.slug}>
            <Link
              href={`/games/${game.slug}`}
              className="group flex h-full flex-col gap-3 rounded-3xl border border-white/10 bg-white/5 p-6 transition hover:-translate-y-0.5 hover:border-violet-400/50 hover:bg-white/10"
            >
              <span className="text-5xl transition group-hover:scale-110">{game.emoji}</span>
              <span className="text-xl font-bold">{game.name}</span>
              <span className="text-sm text-white/60">{game.tagline}</span>
            </Link>
          </li>
        ))}
        <li className="flex flex-col items-center justify-center gap-2 rounded-3xl border border-dashed border-white/10 p-6 text-center text-white/40">
          <span className="text-3xl">✨</span>
          <span className="text-sm">More games coming soon</span>
        </li>
      </ul>
    </main>
  );
}
