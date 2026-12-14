/**
 * Central list of games. To add a new game:
 *   1. Add an entry here.
 *   2. Create its page at src/app/games/<slug>/page.tsx.
 *   3. If it needs content (cards/questions), reuse the `prompts` table
 *      with `game = <slug>` — the admin panel and API already understand it.
 */
import type { ComponentType } from "react";
import { HiLoLogo } from "@/components/HiLoLogo";
import { PickLogo } from "@/components/PickLogo";

export type GameInfo = {
  slug: string;
  name: string;
  tagline: string;
  emoji: string;
  /** Optional custom logo shown instead of the emoji. */
  Logo?: ComponentType<{ className?: string }>;
  /** Whether the admin panel should offer content management for it. */
  hasPrompts: boolean;
};

export const GAMES: GameInfo[] = [
  {
    slug: "truth-or-dare",
    name: "Truth or Dare",
    tagline: "Classic or spicy — take turns and pick your fate.",
    emoji: "🎲",
    hasPrompts: true,
  },
  {
    slug: "higher-or-lower",
    name: "Higher or Lower",
    tagline: "Guess their secret number in the fewest tries. Quick and tense.",
    emoji: "⚡",
    Logo: HiLoLogo,
    hasPrompts: false,
  },
  {
    slug: "guess-my-pick",
    name: "Guess My Pick",
    tagline: "Mind-reading challenge: guess their secret celebrity or character with yes/no questions.",
    emoji: "🔮",
    Logo: PickLogo,
    hasPrompts: false,
  },
];

export function getGame(slug: string): GameInfo | undefined {
  return GAMES.find((g) => g.slug === slug);
}
