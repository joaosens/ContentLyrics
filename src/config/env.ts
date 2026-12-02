const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/**
 * Strip inline comments (` # ...`) and surrounding quotes while preserving leading `#` in hex colors.
 */
export function stripInlineCommentAndQuotes(raw: string): string {
  const trimmed = raw.trim();
  const quoteMatch = trimmed.match(/^(['"])(.*)\1(?:\s+#.*)?$/);
  if (quoteMatch) {
    return quoteMatch[2].trim();
  }
  const commentIdx = trimmed.search(/\s+#/);
  const withoutComment =
    commentIdx >= 0 ? trimmed.slice(0, commentIdx).trim() : trimmed;
  return withoutComment.replace(/^['"]|['"]$/g, '').trim();
}

/**
 * Read a cleaned env variable by exact name, falling back to `REMOTION_<KEY>`.
 */
export function readEnvRaw(key: string): string | undefined {
  if (typeof process === 'undefined' || !process.env) {
    return undefined;
  }
  const direct = process.env[key];
  const fallbackPrefixed = key.startsWith('REMOTION_')
    ? undefined
    : process.env[`REMOTION_${key}`];
  const value = direct !== undefined ? direct : fallbackPrefixed;
  if (value === undefined) {
    return undefined;
  }
  const cleaned = stripInlineCommentAndQuotes(value);
  return cleaned.length > 0 ? cleaned : undefined;
}

/**
 * Read a string environment variable with fallback.
 */
export function readEnvString(key: string, fallback: string): string {
  return readEnvRaw(key) ?? fallback;
}

/**
 * Parse a floating-point environment variable constrained to `[min, max]`.
 */
export function readEnvNumber(
  key: string,
  fallback: number,
  min = -Infinity,
  max = Infinity,
): number {
  const raw = readEnvRaw(key);
  if (raw === undefined) {
    return fallback;
  }
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
}

/**
 * Parse an integer environment variable constrained to `[min, max]`.
 */
export function readEnvInt(
  key: string,
  fallback: number,
  min = 0,
  max = Infinity,
): number {
  const parsed = readEnvNumber(key, Number.NaN, min, max);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  const rounded = Math.round(parsed);
  if (rounded < min || rounded > max) {
    return fallback;
  }
  return rounded;
}

/**
 * Parse a boolean environment variable (`false`, `0`, `no`, `n`, `off` => `false`).
 */
export function readEnvBool(key: string, fallback: boolean): boolean {
  const raw = readEnvRaw(key);
  if (raw === undefined) {
    return fallback;
  }
  return !['false', '0', 'no', 'n', 'off'].includes(raw.toLowerCase());
}

/**
 * Parse a 3- or 6-digit hex color environment variable (`#RGB` or `#RRGGBB`) with fallback.
 */
export function readEnvHexColor(key: string, fallback: string): string {
  const raw = readEnvRaw(key);
  if (raw === undefined || !HEX_COLOR_RE.test(raw)) {
    return fallback;
  }
  return raw.toUpperCase();
}

/**
 * Convert a `#RGB` or `#RRGGBB` hex string to an `rgba(...)` CSS value.
 */
export function hexToRgba(hex: string, alpha: number): string {
  const normalized = HEX_COLOR_RE.test(hex) ? hex.slice(1) : 'FFFFFF';
  const expanded =
    normalized.length === 3
      ? normalized
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : normalized;

  const r = Number.parseInt(expanded.slice(0, 2), 16);
  const g = Number.parseInt(expanded.slice(2, 4), 16);
  const b = Number.parseInt(expanded.slice(4, 6), 16);
  const clampedAlpha = Math.min(1, Math.max(0, alpha));

  return `rgba(${r}, ${g}, ${b}, ${Number(clampedAlpha.toFixed(3))})`;
}
