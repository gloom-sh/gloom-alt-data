import { expect, test } from "bun:test";
import { signedColor } from "gloomberb/components";
import type { ThemeColors } from "gloomberb/theme";
import altDataPlugin from "./index";
import type { CloudAltKpiPoint, CloudAltKpiSeries } from "./api/altdata";
import type { AppAttentionPayload } from "./api/app-attention";
import type { HiringMove, HiringMovesBoard, HiringPayload } from "./api/hiring";
import { formatKpiValue, formatPctDelta, kpiChartPoints, kpiPendingChart, kpiPointStatus, observedKpiSeries, pctDeltaSign, sortAltKpis } from "./alt-kpis/model";
import { buildingNumber, buildingSign } from "./company-attention/building-model";
import { appsModel, attentionNumber, attentionSign, count, hiringAverage, hiringCount, hiringModel, hiringPace, hiringSigned, remoteText } from "./company-attention/model";
import { movesBoardModel, movesNumber, movesSign } from "./company-attention/moves-model";
import { signalsNumber, signalsSign } from "./company-attention/signals-model";
import { fixedSign, formatPlainFixed, formatPlainNumber, formatSignedFixed, formatSignedNumber, roundedSign, signedTone } from "./signed";
import { socialCount, socialRatio, socialStance, stanceWord } from "./social-mentions/model";
import { outlierPrice, outlierPriceSign } from "./social-mentions/outliers-model";
import { formatRating, formatSignedDelta, formatStoreCount, signedDeltaSign } from "./store-footprints/model";

test("exports all 5 alt-data panes", () => {
  expect(altDataPlugin.id).toBe("alt-data-feeds");
  expect(altDataPlugin.panes?.map((p) => p.id)).toEqual(["hiring", "apps", "social-mentions", "store-footprints", "alt-kpis"]);
});

const TODAY = "2026-12-05";

/** A point the service says nothing of. */
function point(date: string, value: number, yoyPct: number | null = null, momPct: number | null = null): Omit<CloudAltKpiPoint, "status" | "periodStatus"> {
  return { date, value, yoyPct, momPct };
}

function kpi(overrides: Partial<CloudAltKpiSeries>): CloudAltKpiSeries {
  return {
    seriesId: "s", entitySlug: "fixture", entityName: "Fixture", primarySymbol: null, metricKey: "fixture", metricName: "Fixture count",
    category: "gov_official", unit: "count", frequency: "monthly", geography: "US",
    latestDate: null, latestValue: null, yoyPct: null, momPct: null, trend: null, points: [],
    ...overrides,
  };
}

// A lock-up calendar on file to the end of next year and a monthly roll-up five days into December, as the service
// sent them: the newest row by date as the latest value. AKPI led with `111 · 2027-12-31` and showed `-88.9%` YoY.
test("AKPI's latest value, date and changes come from the newest complete period, never a scheduled or running one", () => {
  const calendar = observedKpiSeries(kpi({
    seriesId: "calendar", latestDate: "2027-12-31", latestValue: 111, yoyPct: -35.84, momPct: -17.16, trend: "decelerating",
    points: [
      point("2026-10-31", 136, -2.86, -18.56), point("2026-11-30", 126, -4.55, -7.35), point("2026-12-31", 173, 11.04, 37.3),
      point("2027-01-31", 111, -0.88, -35.84), point("2027-12-31", 111, -35.84, -17.16),
    ],
  }), TODAY);
  expect(calendar).toMatchObject({ latestDate: "2026-11-30", latestValue: 126, yoyPct: -4.55, momPct: -7.35, trend: null });
  expect(calendar.points.map((p) => p.status ?? "observed")).toEqual(["observed", "observed", "partial", "scheduled", "scheduled"]);

  const running = kpi({
    seriesId: "rollup", latestDate: "2026-12-31", latestValue: 2, yoyPct: -88.89, trend: "decelerating",
    points: [point("2026-10-31", 9, 80), point("2026-11-30", 10, 150), point("2026-12-31", 2, -88.89)],
  });
  const rollup = observedKpiSeries(running, TODAY);
  expect(rollup).toMatchObject({ latestDate: "2026-11-30", latestValue: 10, yoyPct: 150, trend: null });
  expect(rollup.points.at(-1)).toMatchObject({ date: "2026-12-31", status: "partial" });
  // On the 31st the month still lacks its last day. Its row is the observation from 1 January, as the service sent it.
  expect(observedKpiSeries(running, "2026-12-31")).toMatchObject({ latestDate: "2026-11-30", latestValue: 10, yoyPct: 150, trend: null });
  const ended = observedKpiSeries(running, "2027-01-01");
  expect(ended).toMatchObject({ latestDate: "2026-12-31", latestValue: 2, yoyPct: -88.89, trend: "decelerating" });
  expect(ended.points.some((p) => p.status)).toBe(false);
  // A trend the service measured to the complete month stays; one measured to a row that is not an observation goes.
  expect(observedKpiSeries({ ...running, latestDate: "2026-11-30", latestValue: 10, yoyPct: 150, trend: "accelerating" }, TODAY))
    .toMatchObject({ latestDate: "2026-11-30", latestValue: 10, yoyPct: 150, trend: "accelerating" });
  // A period the service marks as running is not the latest value, whatever its date.
  expect(observedKpiSeries(kpi({
    latestDate: "2026-12-01", latestValue: 2,
    points: [point("2026-11-01", 10, 150), { ...point("2026-12-01", 2, -88.89), status: "partial" }],
  }), TODAY)).toMatchObject({ latestDate: "2026-11-01", latestValue: 10, yoyPct: 150 });
  // Nothing observed yet: no latest value at all.
  expect(observedKpiSeries(kpi({ latestDate: "2027-01-31", latestValue: 111, yoyPct: -0.88, points: [point("2027-01-31", 111, -0.88)] }), TODAY))
    .toMatchObject({ latestDate: null, latestValue: null, yoyPct: null, trend: null });

  // A daily count dated today is the day so far: yesterday's is the latest, and a series observed through yesterday is left alone.
  const today = observedKpiSeries(kpi({
    seriesId: "today", frequency: "daily", latestDate: TODAY, latestValue: 22.21, points: [point("2026-12-03", 24.45, 3), point(TODAY, 22.21, -40)],
  }), TODAY);
  expect(today).toMatchObject({ latestDate: "2026-12-03", latestValue: 24.45, yoyPct: 3 });
  const settled = kpi({ seriesId: "daily", frequency: "daily", latestDate: "2026-12-04", latestValue: 24.45, yoyPct: 3, trend: "stable", points: [point("2026-12-03", 22.21), point("2026-12-04", 24.45, 3)] });
  const daily = observedKpiSeries(settled, TODAY);
  expect(daily).toMatchObject({ latestDate: "2026-12-04", latestValue: 24.45, yoyPct: 3, trend: "stable" });

  // Sorted by As of, newest first: the newest observation leads, not a month of next year.
  expect(sortAltKpis([calendar, rollup, today, daily], { column: "latestDate", direction: "desc" }).map((row) => [row.seriesId, row.latestDate]))
    .toEqual([["daily", "2026-12-04"], ["today", "2026-12-03"], ["calendar", "2026-11-30"], ["rollup", "2026-11-30"]]);

  // The chart's line is the observations; what is running or scheduled is a second line that says so, from the last observation on.
  expect(kpiChartPoints(calendar).map((p) => p.value)).toEqual([136, 126]);
  expect(kpiPendingChart(calendar)).toMatchObject({ label: "Scheduled" });
  expect(kpiPendingChart(calendar)!.points.map((p) => p.value)).toEqual([126, 173, 111, 111]);
  expect(kpiPendingChart(rollup)).toMatchObject({ label: "In progress" });
  expect(kpiPendingChart(rollup)!.points.map((p) => p.value)).toEqual([10, 2]);
  expect(kpiPendingChart(daily)).toBeNull();
});

function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

test("a period is an observation once its last day has ended, on every cadence, unless the service says what it is", () => {
  // With no word from the service a point is judged by its date, the last day of its period, and the cadence: a
  // schedule before the period begins, in progress from its first day to the end of its last, an observation after.
  const periods: Array<[frequency: string, firstDay: string, lastDay: string]> = [
    ["daily", "2026-12-05", "2026-12-05"],
    ["weekly", "2026-11-30", "2026-12-06"],
    ["ten_day", "2026-12-01", "2026-12-10"],
    ["ten_day", "2026-12-11", "2026-12-20"],
    ["ten_day", "2026-02-21", "2026-02-28"],
    ["monthly", "2026-12-01", "2026-12-31"],
    ["monthly", "2028-02-01", "2028-02-29"],
    ["quarterly", "2026-10-01", "2026-12-31"],
    ["event", "2026-12-05", "2026-12-05"],
  ];
  for (const [frequency, firstDay, lastDay] of periods) {
    const on = (day: string) => kpiPointStatus(point(lastDay, 1), frequency, day);
    expect([frequency, lastDay, on(shiftDay(firstDay, -1)), on(firstDay), on(lastDay), on(shiftDay(lastDay, 1))])
      .toEqual([frequency, lastDay, "scheduled", "partial", "partial", null]);
  }

  // What the service states is taken as stated, under either key, before any date is read: a month-end point it calls
  // scheduled is not in progress five days into the month, and one it calls complete is an observation on its last day.
  const monthEnd = point("2026-12-31", 5, -50);
  expect(kpiPointStatus(monthEnd, "monthly", TODAY)).toBe("partial");
  expect(kpiPointStatus({ ...monthEnd, status: "scheduled" }, "monthly", TODAY)).toBe("scheduled");
  expect(kpiPointStatus({ ...monthEnd, periodStatus: "scheduled" }, "monthly", TODAY)).toBe("scheduled");
  expect(kpiPointStatus({ ...monthEnd, status: "complete" }, "monthly", "2026-12-31")).toBeNull();
  expect(kpiPointStatus({ ...monthEnd, periodStatus: "complete" }, "monthly", TODAY)).toBeNull();
  expect(kpiPointStatus({ ...point("2026-11-30", 5), periodStatus: "partial" }, "monthly", TODAY)).toBe("partial");
  expect(kpiPointStatus({ ...monthEnd, status: "partial", periodStatus: "scheduled" }, "monthly", TODAY)).toBe("partial");

  // The pane reads one key: a point that is not an observation carries `status`, and an observation carries neither.
  const stated = observedKpiSeries(kpi({
    latestDate: "2026-11-30", latestValue: 9, yoyPct: 80, trend: "stable",
    points: [
      { ...point("2026-11-30", 9, 80), periodStatus: "complete" },
      { ...point("2026-12-31", 5, -50), periodStatus: "scheduled" },
      { ...point("2027-01-31", 7, 10), status: "scheduled" },
    ],
  }), TODAY);
  expect(stated.points).toEqual([point("2026-11-30", 9, 80), { ...point("2026-12-31", 5, -50), status: "scheduled" as const }, { ...point("2027-01-31", 7, 10), status: "scheduled" as const }]);
  expect(stated).toMatchObject({ latestDate: "2026-11-30", latestValue: 9, yoyPct: 80, trend: "stable" });
  expect(kpiPendingChart(stated)).toMatchObject({ label: "Scheduled" });
});

test("a complete period reported with no number keeps its date and shows no value, change or trend", () => {
  // November is complete and was reported as text, so it is not among the points, which hold numbers only. The
  // changes and trend a service may still send with it are October's.
  const valueless = kpi({
    latestDate: "2026-11-30", latestValue: null, yoyPct: 12.5, momPct: 12.5, trend: "accelerating",
    points: [point("2026-09-30", 8, 10, 1), point("2026-10-31", 9, 12.5, 12.5)],
  });
  const blank = { latestDate: "2026-11-30", latestValue: null, yoyPct: null, momPct: null, trend: null };
  expect(observedKpiSeries(valueless, TODAY)).toMatchObject(blank);
  // The same with periods still to come in the payload, dated or stated: October is not picked in November's place.
  const withPending = observedKpiSeries({ ...valueless, points: [...valueless.points, point("2026-12-31", 2, -80, -77.78), { ...point("2027-01-31", 7, 10), status: "scheduled" }] }, TODAY);
  expect(withPending).toMatchObject(blank);
  expect(withPending.points.map((p) => p.status ?? "observed")).toEqual(["observed", "observed", "partial", "scheduled"]);
  // Once November has its number, its changes and the trend measured to it are shown.
  expect(observedKpiSeries({ ...valueless, latestValue: 10, yoyPct: 25, momPct: 11.11, points: [...valueless.points, point("2026-11-30", 10, 25, 11.11), point("2026-12-31", 2, -80, -77.78)] }, TODAY))
    .toMatchObject({ latestDate: "2026-11-30", latestValue: 10, yoyPct: 25, momPct: 11.11, trend: "accelerating" });
});

const MOCK_COLORS = {
  positive: "green",
  negative: "red",
  textMuted: "neutral",
} as ThemeColors;

test("shared signed formatting helpers preserve formatter rounding and derive sign/tone from formatted digits", () => {
  expect([formatSignedNumber(-0.004, 2), roundedSign(-0.004, 2), signedTone(-0.004, 2)]).toEqual(["0.00", 0, "muted"]);
  expect([formatSignedNumber(-0.005, 2), roundedSign(-0.005, 2), signedTone(-0.005, 2)]).toEqual(["-0.01", -1, "negative"]);
  expect([formatSignedNumber(0.004, 2), roundedSign(0.004, 2), signedTone(0.004, 2)]).toEqual(["0.00", 0, "muted"]);
  expect([formatSignedNumber(0.005, 2), roundedSign(0.005, 2), signedTone(0.005, 2)]).toEqual(["+0.01", 1, "positive"]);
  // Midpoints keep Intl.NumberFormat half-expand rounding rather than pre-rounding with toFixed.
  expect([formatSignedNumber(0.015, 2), roundedSign(0.015, 2), signedTone(0.015, 2)]).toEqual(["+0.02", 1, "positive"]);
  expect([formatSignedNumber(-0.015, 2), roundedSign(-0.015, 2), signedTone(-0.015, 2)]).toEqual(["-0.02", -1, "negative"]);
  expect([formatSignedNumber(1.15, 1), roundedSign(1.15, 1), signedTone(1.15, 1)]).toEqual(["+1.2", 1, "positive"]);
  expect([formatSignedNumber(-1.15, 1), roundedSign(-1.15, 1), signedTone(-1.15, 1)]).toEqual(["-1.2", -1, "negative"]);
  expect([formatSignedNumber(0, 0), roundedSign(0, 0), signedTone(0, 0)]).toEqual(["0", 0, "muted"]);
  expect([formatSignedNumber(-0, 0), roundedSign(-0, 0), signedTone(-0, 0)]).toEqual(["0", 0, "muted"]);
  expect([formatSignedNumber(-0.004, 0), roundedSign(-0.004, 0), signedTone(-0.004, 0)]).toEqual(["0", 0, "muted"]);
  expect([formatSignedNumber(-0.4, 0), roundedSign(-0.4, 0), signedTone(-0.4, 0)]).toEqual(["0", 0, "muted"]);
  expect([formatSignedNumber(-0.5, 0), roundedSign(-0.5, 0), signedTone(-0.5, 0)]).toEqual(["-1", -1, "negative"]);
  expect([formatSignedNumber(0.4, 0), roundedSign(0.4, 0), signedTone(0.4, 0)]).toEqual(["0", 0, "muted"]);
  expect(formatSignedNumber(1234.567, 2)).toBe("+1,234.57");

  expect([formatSignedFixed(-0.004, 2), fixedSign(-0.004, 2)]).toEqual(["0.00", 0]);
  expect([formatSignedFixed(-0.005, 2), fixedSign(-0.005, 2)]).toEqual(["-0.01", -1]);
  expect([formatSignedFixed(0.004, 2), fixedSign(0.004, 2)]).toEqual(["0.00", 0]);
  expect([formatSignedFixed(0, 0), fixedSign(0, 0)]).toEqual(["0", 0]);
  expect(formatPlainFixed(-0.004, 2)).toBe("0.00");
  expect(formatPlainFixed(-0.005, 2)).toBe("-0.01");

  expect(formatPlainNumber(-0.004, 2)).toBe("0.00");
  expect(formatPlainNumber(-0.005, 2)).toBe("-0.01");
  expect(formatPlainNumber(0.004, 2)).toBe("0.00");
  expect(formatPlainNumber(0.015, 2)).toBe("0.02");
  expect(formatPlainNumber(-0.015, 2)).toBe("-0.02");
  expect(formatPlainNumber(1.15, 1)).toBe("1.2");
  expect(formatPlainNumber(0, 0)).toBe("0");
  expect(formatPlainNumber(-0.004, 0)).toBe("0");
});

test("APPS and HIRE formatters and header figures round first before picking sign and colour", () => {
  // Two-decimal signed columns (drift, velocity)
  for (const col of ["drift", "velocity"]) {
    expect([attentionNumber(col, -0.004), signedColor(attentionSign(col, -0.004), MOCK_COLORS)]).toEqual(["0.00", "neutral"]);
    expect([attentionNumber(col, -0.005), signedColor(attentionSign(col, -0.005), MOCK_COLORS)]).toEqual(["-0.01", "red"]);
    expect([attentionNumber(col, 0.004), signedColor(attentionSign(col, 0.004), MOCK_COLORS)]).toEqual(["0.00", "neutral"]);
    expect([attentionNumber(col, 0.005), signedColor(attentionSign(col, 0.005), MOCK_COLORS)]).toEqual(["+0.01", "green"]);
    expect([attentionNumber(col, 0.015), signedColor(attentionSign(col, 0.015), MOCK_COLORS)]).toEqual(["+0.02", "green"]);
    expect([attentionNumber(col, -0.015), signedColor(attentionSign(col, -0.015), MOCK_COLORS)]).toEqual(["-0.02", "red"]);
  }
  // One-decimal signed column (change)
  expect([attentionNumber("change", -0.04), signedColor(attentionSign("change", -0.04), MOCK_COLORS)]).toEqual(["0.0", "neutral"]);
  expect([attentionNumber("change", -0.05), signedColor(attentionSign("change", -0.05), MOCK_COLORS)]).toEqual(["-0.1", "red"]);
  expect([attentionNumber("change", 0.04), signedColor(attentionSign("change", 0.04), MOCK_COLORS)]).toEqual(["0.0", "neutral"]);
  // Zero-decimal signed columns (net, growth)
  for (const col of ["net", "growth"]) {
    expect([attentionNumber(col, -0.004), signedColor(attentionSign(col, -0.004), MOCK_COLORS)]).toEqual(["0", "neutral"]);
    expect([attentionNumber(col, -0.4), signedColor(attentionSign(col, -0.4), MOCK_COLORS)]).toEqual(["0", "neutral"]);
    expect([attentionNumber(col, -0.5), signedColor(attentionSign(col, -0.5), MOCK_COLORS)]).toEqual(["-1", "red"]);
    expect([attentionNumber(col, 0.4), signedColor(attentionSign(col, 0.4), MOCK_COLORS)]).toEqual(["0", "neutral"]);
    expect([attentionNumber(col, 0), signedColor(attentionSign(col, 0), MOCK_COLORS)]).toEqual(["0", "neutral"]);
  }
  // Unsigned columns and helpers never emit -0 / -0.00 and keep Intl half-expand midpoints
  expect(attentionNumber("z", -0.004)).toBe("0.00");
  expect(attentionNumber("z", -0.005)).toBe("-0.01");
  expect(count(-0.004)).toBe("0");
  expect(count(0)).toBe("0");
  expect(remoteText(-0.4, 5)).toBe("0% of 5 known");
  expect(hiringCount(-0.4)).toBe("0");
  expect(hiringPace(-0.04)).toBe("0.0x");
  expect(hiringPace(1.15)).toBe("1.2x");
  expect(hiringAverage(-0.04)).toBe("0.0");
  expect(hiringSigned(-0.004, 2)).toBe("0.00");
  expect(hiringSigned(-0.005, 2)).toBe("-0.01");
  expect(hiringSigned(0.004, 2)).toBe("0.00");
  expect(hiringSigned(0.015, 2)).toBe("+0.02");
  expect(hiringSigned(-0.015, 2)).toBe("-0.02");
  expect(hiringSigned(0, 0)).toBe("0");

  // APPS header figures: Rating drift / Rank velocity / Ratings added
  const appPayload = (overrides: Partial<AppAttentionPayload["summary"]>): AppAttentionPayload => ({
    generatedAt: "2026-12-05T00:00:00Z",
    access: "pro",
    status: "ready",
    symbol: null,
    summary: {
      appCount: 5, companyCount: 1, countryCount: 1, observationCount: 5, mappedObservationCount: 5,
      attentionScore: 50, rankVelocity7d: -0.004, ratingChange7d: -0.004, ratingCountGrowth7d: 0,
      comparableSeries7d: 5, firstObservedAt: "2026-11-01", lastObservedAt: "2026-12-05",
      ...overrides,
    },
    apps: [], companies: [], peers: [], history: [], countries: [], spreads: [], evidence: [],
    coverage: {
      configuredCountries: ["US"], observedCountries: ["US"], availableCharts: ["free"], categories: [],
      sources: [], limitations: [], historyDays: 30, staleAfterHours: 48,
    },
    locked: { apps: 0, companies: 0, peers: 0, history: 0, countries: 0, spreads: 0, evidence: 0 },
  });
  expect(appsModel(appPayload({})).figures).toMatchObject([
    { label: "Attention score", value: "50.0" },
    { label: "Rank velocity", value: "0" },
    { label: "Rating drift", value: "0" },
    { label: "Ratings added", value: "0" },
  ]);
  expect(appsModel(appPayload({ rankVelocity7d: 0.004, ratingChange7d: -0.005, ratingCountGrowth7d: -0.004 })).figures).toMatchObject([
    { label: "Attention score", value: "50.0" },
    { label: "Rank velocity", value: "0" },
    { label: "Rating drift", value: "-0.01" },
    { label: "Ratings added", value: "0" },
  ]);
  expect(appsModel(appPayload({ rankVelocity7d: 1.2, ratingChange7d: -0.015, ratingCountGrowth7d: 12 })).figures).toMatchObject([
    { label: "Attention score", value: "50.0" },
    { label: "Rank velocity", value: "+1.2" },
    { label: "Rating drift", value: "-0.02" },
    { label: "Ratings added", value: "+12" },
  ]);

  // HIRE header figures: Capture change rounds before picking sign and tone; Z-score avoids -0.00
  const hiringPayload = (netChange: number, zScore: number): HiringPayload => ({
    generatedAt: "2026-12-05T00:00:00Z", proRequired: true,
    entityId: "e1", symbol: "ACME", name: "Acme Corp", sector: null, mappingConfidence: 1, mappingSourceUrl: null,
    historyWeeks: 4, status: "ok", signal: null, zScore,
    latest: {
      week: "2026-12-01", observedAt: "2026-12-05T00:00:00Z",
      openCount: 10, added: 0, removed: 0, netChange, changePct: 0,
      remoteShare: null, remoteKnown: null, evergreenCount: 0, sourceCount: 1, completeness: "complete",
      confidence: 1, kind: "observed",
    },
    series: [], functions: [], seniority: [], countries: [], locations: [], signals: [], peers: [], evidence: [],
    coverage: {
      sourceTickers: ["ACME"], sourceUrls: [], firstObservedAt: "2026-11-01", lastObservedAt: "2026-12-05",
      knownCountryShare: 1, classifiedShare: 1, remoteKnownShare: 1, comparability: "ok",
    },
    preview: false, locked: { evidence: 0, history: 0, peers: 0, mix: 0, signals: 0 },
  });
  expect(hiringModel(hiringPayload(-0.4, -0.004)).figures).toMatchObject([
    { label: "Open roles", value: "10" },
    { label: "Capture change", value: "0", tone: "muted" },
    { label: "Z-score", value: "0.00" },
  ]);
  expect(hiringModel(hiringPayload(-0.5, -0.005)).figures).toMatchObject([
    { label: "Open roles", value: "10" },
    { label: "Capture change", value: "-1", tone: "negative" },
    { label: "Z-score", value: "-0.01" },
  ]);
  expect(hiringModel(hiringPayload(0.4, 0.004)).figures).toMatchObject([
    { label: "Open roles", value: "10" },
    { label: "Capture change", value: "0", tone: "muted" },
    { label: "Z-score", value: "0.00" },
  ]);
});

test("HIRE Building, Moves, and Signals formatters and signs round first", () => {
  // Building: change (points, keeping toFixed rounding) and z (1 decimal)
  expect([buildingNumber("change", -0.0004), signedColor(buildingSign("change", -0.0004), MOCK_COLORS)]).toEqual(["0 pts", "neutral"]);
  expect([buildingNumber("change", -0.0005), signedColor(buildingSign("change", -0.0005), MOCK_COLORS)]).toEqual(["-0.1 pts", "red"]);
  expect([buildingNumber("change", 0.0004), signedColor(buildingSign("change", 0.0004), MOCK_COLORS)]).toEqual(["0 pts", "neutral"]);
  expect([buildingNumber("change", 0), signedColor(buildingSign("change", 0), MOCK_COLORS)]).toEqual(["0 pts", "neutral"]);
  expect([buildingNumber("change", 0.0115), signedColor(buildingSign("change", 0.0115), MOCK_COLORS)]).toEqual(["+1.1 pts", "green"]);
  expect([buildingNumber("z", -0.004), signedColor(buildingSign("z", -0.004), MOCK_COLORS)]).toEqual(["0.0", "neutral"]);
  expect([buildingNumber("z", -0.04), signedColor(buildingSign("z", -0.04), MOCK_COLORS)]).toEqual(["0.0", "neutral"]);
  expect([buildingNumber("z", -0.05), signedColor(buildingSign("z", -0.05), MOCK_COLORS)]).toEqual(["-0.1", "red"]);
  expect([buildingNumber("z", 0.04), signedColor(buildingSign("z", 0.04), MOCK_COLORS)]).toEqual(["0.0", "neutral"]);
  expect(buildingNumber("roles", 0)).toBe("0");

  // Moves: z (1 decimal) and change (Math.round integer)
  expect([movesNumber("z", -0.004), signedColor(movesSign("z", -0.004), MOCK_COLORS)]).toEqual(["0.0", "neutral"]);
  expect([movesNumber("z", -0.04), signedColor(movesSign("z", -0.04), MOCK_COLORS)]).toEqual(["0.0", "neutral"]);
  expect([movesNumber("z", -0.05), signedColor(movesSign("z", -0.05), MOCK_COLORS)]).toEqual(["-0.1", "red"]);
  expect([movesNumber("z", 0.04), signedColor(movesSign("z", 0.04), MOCK_COLORS)]).toEqual(["0.0", "neutral"]);
  expect([movesNumber("change", -0.004), signedColor(movesSign("change", -0.004), MOCK_COLORS)]).toEqual(["0", "neutral"]);
  expect([movesNumber("change", -0.4), signedColor(movesSign("change", -0.4), MOCK_COLORS)]).toEqual(["0", "neutral"]);
  expect([movesNumber("change", -0.5), signedColor(movesSign("change", -0.5), MOCK_COLORS)]).toEqual(["0", "neutral"]);
  expect([movesNumber("change", -0.6), signedColor(movesSign("change", -0.6), MOCK_COLORS)]).toEqual(["-1", "red"]);
  expect([movesNumber("change", 8 - 10.5), signedColor(movesSign("change", 8 - 10.5), MOCK_COLORS)]).toEqual(["-2", "red"]);
  expect([movesNumber("change", 0.4), signedColor(movesSign("change", 0.4), MOCK_COLORS)]).toEqual(["0", "neutral"]);
  expect([movesNumber("change", 0), signedColor(movesSign("change", 0), MOCK_COLORS)]).toEqual(["0", "neutral"]);

  // Moves driver label also keeps Math.round and collapses -0 to "0"
  const moveWithDriver = (newRoles: number, baselineMean: number): HiringMove => ({
    symbol: "ACME", name: "Acme Corp", sector: null, industry: null, week: "2026-12-01",
    newRoles, closedRoles: 0, openRoles: 20, ratio: 0.76, zScore: -1.2, direction: "slowing", signal: "slowing",
    peerRelative: 0.8, baseline: { weeks: 4, mean: baselineMean, sd: 1, values: [] },
    peers: { group: "universe", label: "All", companies: 10, medianRatio: 1 },
    drivers: [{ id: "eng", label: "Engineering", newRoles, baselineMean }],
    topTitles: [], sourceTickers: ["ACME"], why: "", computedAt: "2026-12-05T00:00:00Z", firstComputedAt: "2026-12-05T00:00:00Z",
  });
  const movesBoard = (moves: HiringMove[]): HiringMovesBoard => ({
    generatedAt: "2026-12-05T00:00:00Z", proRequired: true, preview: false, week: "2026-12-01",
    filter: "all", total: moves.length, locked: 0, moves,
    coverage: { measured: moves.length, unmeasured: 0, unmeasuredReasons: {}, baselineWeeks: 4, signals: { accelerating: 0, slowing: moves.length, withPeers: 0 }, computedAt: "2026-12-05T00:00:00Z" },
  });
  expect(movesBoardModel(movesBoard([moveWithDriver(8, 10.5), moveWithDriver(10, 10.4)]), "all").sections.board!.rows.map((r) => r.values.driver))
    .toEqual(["Engineering -2", "Engineering 0"]);

  // Signals: z (1 decimal)
  expect([signalsNumber("z", -0.004), signedColor(signalsSign("z", -0.004), MOCK_COLORS)]).toEqual(["0.0", "neutral"]);
  expect([signalsNumber("z", -0.04), signedColor(signalsSign("z", -0.04), MOCK_COLORS)]).toEqual(["0.0", "neutral"]);
  expect([signalsNumber("z", -0.05), signedColor(signalsSign("z", -0.05), MOCK_COLORS)]).toEqual(["-0.1", "red"]);
  expect([signalsNumber("z", 0.04), signedColor(signalsSign("z", 0.04), MOCK_COLORS)]).toEqual(["0.0", "neutral"]);
  expect(signalsNumber("newRoles", 0)).toBe("0");
});

test("BUZZ, STORES, and AKPI formatters and tones round first and never emit negative zero", () => {
  // BUZZ: socialStance normalises negative zero; stanceWord keeps the raw +/-0.15 cutoff
  expect([socialStance(-0.004), stanceWord(-0.004)]).toEqual(["0.00", "mixed"]);
  expect([socialStance(-0.005), stanceWord(-0.005)]).toEqual(["-0.01", "mixed"]);
  expect([socialStance(0.004), stanceWord(0.004)]).toEqual(["0.00", "mixed"]);
  expect([socialStance(0), stanceWord(0)]).toEqual(["0.00", "mixed"]);
  expect([socialStance(0.146), stanceWord(0.146)]).toEqual(["+0.15", "mixed"]);
  expect([socialStance(-0.146), stanceWord(-0.146)]).toEqual(["-0.15", "mixed"]);
  expect([socialStance(0.15), stanceWord(0.15)]).toEqual(["+0.15", "bullish"]);
  expect([socialStance(-0.15), stanceWord(-0.15)]).toEqual(["-0.15", "bearish"]);
  expect(socialCount(-0.004)).toBe("0");
  expect(socialCount(0)).toBe("0");
  expect(socialRatio(-0.04)).toBe("0.0x");
  expect([outlierPrice({ price: { changePct: -0.004, asOf: "" } }), signedColor(outlierPriceSign({ price: { changePct: -0.004, asOf: "" } }), MOCK_COLORS)]).toEqual(["0.00%", "neutral"]);
  expect([outlierPrice({ price: { changePct: -0.005, asOf: "" } }), signedColor(outlierPriceSign({ price: { changePct: -0.005, asOf: "" } }), MOCK_COLORS)]).toEqual(["-0.01%", "red"]);
  expect([outlierPrice({ price: { changePct: 0.004, asOf: "" } }), signedColor(outlierPriceSign({ price: { changePct: 0.004, asOf: "" } }), MOCK_COLORS)]).toEqual(["0.00%", "neutral"]);
  expect([outlierPrice({ price: { changePct: 0, asOf: "" } }), signedColor(outlierPriceSign({ price: { changePct: 0, asOf: "" } }), MOCK_COLORS)]).toEqual(["0.00%", "neutral"]);

  // STORES: formatSignedDelta / signedDeltaSign / formatStoreCount / formatRating
  expect([formatSignedDelta(-0.004), signedDeltaSign(-0.004)]).toEqual(["0", 0]);
  expect([formatSignedDelta(-0.4), signedDeltaSign(-0.4)]).toEqual(["0", 0]);
  expect([formatSignedDelta(-0.5), signedDeltaSign(-0.5)]).toEqual(["-1", -1]);
  expect([formatSignedDelta(0.004), signedDeltaSign(0.004)]).toEqual(["0", 0]);
  expect([formatSignedDelta(0.4), signedDeltaSign(0.4)]).toEqual(["0", 0]);
  expect([formatSignedDelta(0), signedDeltaSign(0)]).toEqual(["0", 0]);
  expect([formatSignedDelta(-0), signedDeltaSign(-0)]).toEqual(["0", 0]);
  expect(formatStoreCount(-0.004)).toBe("0");
  expect(formatStoreCount(0)).toBe("0");
  expect(formatRating(-0.004)).toBe("0.00");
  expect(formatRating(-0.005)).toBe("-0.01");
  expect(formatRating(0.004)).toBe("0.00");

  // AKPI: formatPctDelta / pctDeltaSign / formatKpiValue
  expect([formatPctDelta(-0.004), pctDeltaSign(-0.004)]).toEqual(["0.0%", 0]);
  expect([formatPctDelta(-0.04), pctDeltaSign(-0.04)]).toEqual(["0.0%", 0]);
  expect([formatPctDelta(-0.05), pctDeltaSign(-0.05)]).toEqual(["-0.1%", -1]);
  expect([formatPctDelta(0.004), pctDeltaSign(0.004)]).toEqual(["0.0%", 0]);
  expect([formatPctDelta(0.04), pctDeltaSign(0.04)]).toEqual(["0.0%", 0]);
  expect([formatPctDelta(0), pctDeltaSign(0)]).toEqual(["0.0%", 0]);
  expect(formatKpiValue(-0.004, "%")).toBe("0.0%");
  expect(formatKpiValue(-0.05, "%")).toBe("-0.1%");
  expect(formatKpiValue(0.004, "%")).toBe("0.0%");
  expect(formatKpiValue(0, "%")).toBe("0.0%");
  expect(formatKpiValue(-0.004)).toBe("0.00");
  expect(formatKpiValue(-0.005)).toBe("-0.01");
  expect(formatKpiValue(0.004)).toBe("0.00");
  expect(formatKpiValue(0)).toBe("0");
  expect(formatKpiValue(-0)).toBe("0");
});
