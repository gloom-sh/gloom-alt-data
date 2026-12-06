import { MISSING_VALUE, formatNumber } from "gloomberb/utils";

/**
 * Format an unsigned number with grouping commas at `decimals` places using `formatNumber`.
 * Formats first to preserve `Intl.NumberFormat` rounding, then drops `"-"` when every digit is zero.
 */
export function formatPlainNumber(value: number | null | undefined, decimals = 0): string {
  if (value == null || !Number.isFinite(value)) return MISSING_VALUE;
  const body = formatNumber(Math.abs(value), decimals);
  return value < 0 && /[1-9]/.test(body) ? `-${body}` : body;
}

/**
 * Format a signed number with grouping commas at `decimals` places using `formatNumber`.
 * Formats first to preserve `Intl.NumberFormat` rounding, then picks the sign from the formatted
 * result: a value whose digits are all zero prints with no sign (`0`, `0.00`), never `-0`, `-0.00`,
 * `+0`, or `+0.00`.
 */
export function formatSignedNumber(value: number | null | undefined, decimals = 0): string {
  if (value == null || !Number.isFinite(value)) return MISSING_VALUE;
  const body = formatNumber(Math.abs(value), decimals);
  if (!/[1-9]/.test(body)) return body;
  return `${value > 0 ? "+" : "-"}${body}`;
}

/**
 * Sign of `value` derived from `formatNumber(Math.abs(value), decimals)`: `-1`, `0` (neutral), or `1`.
 * Values whose formatted digits are all zero are neutral, matching `formatSignedNumber`.
 */
export function roundedSign(value: number | null | undefined, decimals = 0): -1 | 0 | 1 {
  if (value == null || !Number.isFinite(value)) return 0;
  const body = formatNumber(Math.abs(value), decimals);
  if (!/[1-9]/.test(body)) return 0;
  return value > 0 ? 1 : -1;
}

/**
 * Stat tone derived from `roundedSign(value, decimals)`.
 * Values that format as zero return `"muted"` rather than `"positive"` or `"negative"`.
 */
export function signedTone(value: number | null | undefined, decimals = 0): "positive" | "negative" | "muted" {
  const sign = roundedSign(value, decimals);
  return sign > 0 ? "positive" : sign < 0 ? "negative" : "muted";
}

/**
 * Format an unsigned fixed-decimal number without grouping commas.
 * Formats first with `toFixed`, then drops `"-"` when every digit is zero.
 */
export function formatPlainFixed(value: number | null | undefined, decimals = 2): string {
  if (value == null || !Number.isFinite(value)) return MISSING_VALUE;
  const fixed = Math.abs(value).toFixed(decimals);
  return value < 0 && /[1-9]/.test(fixed) ? `-${fixed}` : fixed;
}

/**
 * Format a signed fixed-decimal number without grouping commas.
 * Formats first with `toFixed`, then drops the sign when every digit is zero.
 */
export function formatSignedFixed(value: number | null | undefined, decimals = 2): string {
  if (value == null || !Number.isFinite(value)) return MISSING_VALUE;
  const fixed = Math.abs(value).toFixed(decimals);
  if (!/[1-9]/.test(fixed)) return fixed;
  return `${value > 0 ? "+" : "-"}${fixed}`;
}

/**
 * Sign of `value` derived from `Math.abs(value).toFixed(decimals)`: `-1`, `0` (neutral), or `1`.
 * Values whose formatted digits are all zero are neutral, matching `formatSignedFixed`.
 */
export function fixedSign(value: number | null | undefined, decimals = 2): -1 | 0 | 1 {
  if (value == null || !Number.isFinite(value)) return 0;
  const fixed = Math.abs(value).toFixed(decimals);
  if (!/[1-9]/.test(fixed)) return 0;
  return value > 0 ? 1 : -1;
}
