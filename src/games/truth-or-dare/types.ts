export const KINDS = ["truth", "dare"] as const;
export const LEVELS = ["normal", "hot"] as const;

export type Kind = (typeof KINDS)[number];
export type Level = (typeof LEVELS)[number];

export type Prompt = {
  id: number;
  game: string;
  kind: Kind;
  level: Level;
  category: string;
  emoji: string;
  text: string;
  createdAt: string;
};

export type PromptInput = Pick<Prompt, "kind" | "level" | "category" | "emoji" | "text">;

export function isKind(v: unknown): v is Kind {
  return typeof v === "string" && (KINDS as readonly string[]).includes(v);
}

export function isLevel(v: unknown): v is Level {
  return typeof v === "string" && (LEVELS as readonly string[]).includes(v);
}
