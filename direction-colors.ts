import { toneColor, type StatItem, type StateTone } from "gloomberb/components";
import { priceColor } from "gloomberb/theme";

type Palette = Parameters<typeof priceColor>[1] & {};

/** Rising and falling take the reader's market colors, as every price does; any other tone keeps its own. */
export function directionColor(tone: StateTone, colors: Palette): string {
  return tone === "positive" ? priceColor(1, colors) : tone === "negative" ? priceColor(-1, colors) : toneColor(tone, colors);
}

/** A header's figures whose tone says which way they went, in the same colors. */
export function directionFigures(figures: readonly StatItem[] | undefined, colors: Palette): StatItem[] | undefined {
  return figures?.map((item) => item.tone === "positive" || item.tone === "negative" ? { ...item, color: directionColor(item.tone, colors) } : item);
}
