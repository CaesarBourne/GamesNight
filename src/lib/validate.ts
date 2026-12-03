/** Trim an optional short string field (category, emoji); anything invalid becomes "". */
export function cleanShort(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
