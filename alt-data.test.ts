import { expect, test } from "bun:test";
import altDataPlugin from "./index";
import type { CloudAltKpiPoint, CloudAltKpiSeries } from "./api/altdata";
import { kpiChartPoints, kpiPendingChart, kpiPointStatus, observedKpiSeries, sortAltKpis } from "./alt-kpis/model";

test("exports all 5 alt-data panes", () => {
  expect(altDataPlugin.id).toBe("alt-data-feeds");
  expect(altDataPlugin.panes?.map((p) => p.id)).toEqual(["hiring", "apps", "social-mentions", "store-footprints", "alt-kpis"]);
});

const TODAY = "2026-12-05";

function point(date: string, value: number, yoyPct: number | null = null, momPct: number | null = null): CloudAltKpiPoint {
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
  // The month's row is the observation once the month has run, and the series is left as the service sent it.
  expect(observedKpiSeries(running, "2026-12-31")).toBe(running);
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

  const daily = kpi({ seriesId: "daily", frequency: "daily", latestDate: TODAY, latestValue: 22.21, points: [point("2026-12-04", 24.45), point(TODAY, 22.21)] });
  expect(observedKpiSeries(daily, TODAY)).toBe(daily);
  expect(kpiPointStatus(point("2026-12-06", 20), "daily", TODAY)).toBe("scheduled");
  expect(kpiPointStatus(point("2026-12-07", 20), "weekly", TODAY)).toBe("partial");
  expect(kpiPointStatus(point("2027-03-31", 20), "quarterly", TODAY)).toBe("scheduled");

  // Sorted by As of, newest first: today's observation leads, not a month of next year.
  expect(sortAltKpis([calendar, rollup, daily], { column: "latestDate", direction: "desc" }).map((row) => [row.seriesId, row.latestDate]))
    .toEqual([["daily", TODAY], ["calendar", "2026-11-30"], ["rollup", "2026-11-30"]]);

  // The chart's line is the observations; what is running or scheduled is a second line that says so, from the last observation on.
  expect(kpiChartPoints(calendar).map((p) => p.value)).toEqual([136, 126]);
  expect(kpiPendingChart(calendar)).toMatchObject({ label: "Scheduled" });
  expect(kpiPendingChart(calendar)!.points.map((p) => p.value)).toEqual([126, 173, 111, 111]);
  expect(kpiPendingChart(rollup)).toMatchObject({ label: "In progress" });
  expect(kpiPendingChart(rollup)!.points.map((p) => p.value)).toEqual([10, 2]);
  expect(kpiPendingChart(daily)).toBeNull();
});
