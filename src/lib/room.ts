const MAX_STATE_BYTES = 64 * 1024;

/** Room codes are 6 chars; accept any case and stray spaces from typing. */
export function cleanCode(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  return /^[A-Z0-9]{4,8}$/.test(code) ? code : null;
}

/** Rooms store the game's JSON state as-is; just make sure it's a small object. */
export function parseRoomState(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const json = JSON.stringify(value);
  return json.length <= MAX_STATE_BYTES ? json : null;
}
