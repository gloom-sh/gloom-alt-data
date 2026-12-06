import { MISSING_VALUE, formatNumber } from "gloomberb/utils";

/** Round a finite number to `decimals` places, collapsing `-0` to `0`. */
export function roundToDecimals(value: number, decimals = 0): number {
  if (!Number.isFinite(value)) return value;
  const rounded = Number(value.toFixed(decimals));
  return rounded === 0 ? 0 : rounded;
}

/**
 * Sign of `value` after rounding to `decimals` places: `-1`, `0` (neutral), or `1`.
 * Values that round to zero at display precision are neutral, never positive or negative.
 */
export function roundedSign(value: number | null | undefined, decimals = 0): -1 | 0 | 1 {
  if (value == null || !Number.isFinite(value)) return 0;
  const rounded = roundToDecimals(value, decimals);
  return rounded > 0 ? 1 : rounded < 0 ? -1 : 0;
}

/**
 * Stat tone picked from the rounded value at `decimals` places.
 * Values that round to zero return `"muted"` rather than `"positive"` or `"negative"`.
 */
export function signedTone(value: number | null | undefined, decimals = 0): "positive" | "negative" | "muted" {
  const sign = roundedSign(value, decimals);
  return sign > 0 ? "positive" : sign < 0 ? "negative" : "muted";
}

/** Format an unsigned number with grouping commas at `decimals` places, never printing `-0` or `-0.00`. */
export function formatPlainNumber(value: number | null | undefined, decimals = 0): string {
  if (value == null || !Number.isFinite(value)) return MISSING_VALUE;
  return formatNumber(roundToDecimals(value, decimals), decimals);
}

/**
 * Format a signed number with grouping commas at `decimals` places.
 * Rounds first, then picks the sign from the rounded value: a value that rounds
 * to zero prints with no sign (`0`, `0.00`), never `-0`, `-0.00`, `+0`, or `+0.00`.
 */
export function formatSignedNumber(value: number | null | undefined, decimals = 0): string {
  if (value == null || !Number.isFinite(value)) return MISSING_VALUE;
  const rounded = roundToDecimals(value, decimals);
  return `${rounded > 0 ? "+" : ""}${formatNumber(rounded, decimals)}`;
}

/**
 * Format a signed fixed-decimal number without grouping commas at `decimals` places.
 * Rounds first, then picks the sign from the rounded value: a value that rounds
 * to zero prints with no sign (`0`, `0.00`), never `-0`, `-0.00`, `+0`, or `+0.00`.
 */
export function formatSignedFixed(value: number | null | undefined, decimals = 2): string {
  if (value == null || !Number.isFinite(value)) return MISSING_VALUE;
  const rounded = roundToDecimals(value, decimals);
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(decimals)}`;
}
