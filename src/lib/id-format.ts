/**
 * Configurable ID formats, e.g. "{CODE}/{YYYY}/{SEQ:4}" -> "DEMO/2026/0007".
 * Tokens: {CODE} school code, {YYYY} 4-digit year, {YY} 2-digit year,
 *         {SEQ:n} zero-padded sequence (n digits, default 4).
 * The sequence resets per year when the format contains a year token.
 */
export const DEFAULT_STUDENT_ID_FORMAT = "{CODE}{YY}{SEQ:4}";
export const DEFAULT_STAFF_ID_FORMAT = "{CODE}-STF-{SEQ:3}";

export function validateIdFormat(format: string): string | null {
  if (!/\{SEQ(:\d)?\}/.test(format)) return "The format must include {SEQ} or {SEQ:n}.";
  const stripped = format.replace(/\{(CODE|YYYY|YY|SEQ(:\d)?)\}/g, "");
  if (/[{}]/.test(stripped)) return "Unknown token. Use {CODE}, {YYYY}, {YY} and {SEQ:n}.";
  if (/[^A-Za-z0-9\-\/_.]/.test(stripped)) return "Only letters, digits, - / _ . are allowed outside tokens.";
  return null;
}

export function sequenceScope(format: string, year: number): string {
  return /\{YYYY\}|\{YY\}/.test(format) ? String(year) : "all";
}

export function formatId(format: string, ctx: { code: string; year: number; seq: number }): string {
  return format
    .replace(/\{CODE\}/g, ctx.code.toUpperCase())
    .replace(/\{YYYY\}/g, String(ctx.year))
    .replace(/\{YY\}/g, String(ctx.year).slice(-2))
    .replace(/\{SEQ(?::(\d))?\}/g, (_m, n) => String(ctx.seq).padStart(Number(n ?? 4), "0"));
}
