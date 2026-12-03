import type { CSSProperties } from "react";
import type { Kind, Prompt } from "@/games/truth-or-dare/types";

const ACCENT: Record<Kind, string> = { truth: "#ff4d5e", dare: "#2fd27a" };

function textSize(len: number) {
  if (len < 55) return "text-[1.75rem]";
  if (len < 95) return "text-[1.5rem]";
  if (len < 140) return "text-[1.3rem]";
  return "text-[1.15rem]";
}

/**
 * The playing card, modelled on the printed deck: dark face, coloured
 * border (red truth / green dare), category line, emoji and big text.
 * It flips in from its back each time `drawId` changes.
 */
export function PromptCard({
  kind,
  prompt,
  text,
  player,
  asker,
  drawId,
}: {
  kind: Kind;
  prompt: Prompt | null;
  text: string;
  player: string;
  asker: string;
  drawId: number;
}) {
  const accent = ACCENT[kind];
  const label = kind === "truth" ? "Truth" : "Dare";
  const style = { "--accent": accent } as CSSProperties;

  return (
    <div
      key={drawId}
      className="card-deal mx-auto w-full"
      style={{ maxWidth: "min(100%, 25rem, 44dvh)" }}
    >
      <div className="card-flip relative aspect-[3/4]" style={style}>
        {/* back */}
        <div className="card-face card-back grid place-items-center rounded-[28px] border-2 border-[var(--accent)] bg-[#141218] shadow-[0_0_0_4px_#0b0a0e]">
          <div className="absolute inset-3 rounded-[20px] bg-[repeating-linear-gradient(45deg,color-mix(in_srgb,var(--accent)_18%,transparent)_0_10px,transparent_10px_20px)]" />
          <div className="relative grid size-28 place-items-center rounded-full border-2 border-[var(--accent)] bg-[#141218] text-5xl">
            {kind === "truth" ? "🤫" : "😈"}
          </div>
          <p className="absolute bottom-8 text-sm font-black uppercase tracking-[0.4em] text-[var(--accent)]">
            {label}
          </p>
        </div>

        {/* front */}
        <article className="card-face card-front flex flex-col rounded-[28px] border-2 border-[var(--accent)] px-6 pb-4 pt-5 text-center">
          {prompt?.level === "hot" && (
            <span className="absolute right-4 top-4 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-300">
              🔥 Hot
            </span>
          )}
          <header>
            <p className="text-sm font-black uppercase tracking-[0.3em] text-[var(--accent)]">
              {label}
            </p>
            <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.18em] text-white/55">
              {prompt?.category || (prompt?.level === "hot" ? "Spicy" : "Classic")}
            </p>
            <div className="mx-auto mt-3 h-px w-full bg-gradient-to-r from-transparent via-white/25 to-transparent" />
          </header>

          <div className="emoji-float mt-4 text-6xl leading-none drop-shadow-[0_6px_20px_var(--accent)]">
            {prompt?.emoji || (kind === "truth" ? "💬" : "🔥")}
          </div>

          <p
            className={`flex flex-1 items-center justify-center font-extrabold leading-snug tracking-tight text-white ${textSize(
              text.length,
            )}`}
          >
            {prompt ? text : `No ${kind}s for this vibe yet — add some in the admin panel.`}
          </p>

          <p className="mx-auto mb-3 rounded-full bg-white/5 px-3 py-1 text-xs text-white/70">
            {asker} {kind === "truth" ? "asks" : "dares"} <b className="text-white">{player}</b>
          </p>
          <p className="text-[10px] font-medium uppercase italic tracking-[0.15em] text-white/40">
            Consent first • Pass any card
          </p>
        </article>
      </div>
    </div>
  );
}
