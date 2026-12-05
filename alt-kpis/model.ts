import type { CloudAltKpiPendingStatus, CloudAltKpiPoint, CloudAltKpiSeries } from "../api/altdata";
import type { DataTableColumn } from "gloomberb/components";
import { MISSING_VALUE } from "gloomberb/utils";

export const ALT_KPI_COUNTRY_OPTIONS = [
  { value: "", label: "All markets" },
  { value: "JP", label: "Japan" },
  { value: "KR", label: "Korea" },
  { value: "CN", label: "China" },
  { value: "HK", label: "Hong Kong" },
  { value: "TW", label: "Taiwan" },
  { value: "IN", label: "India" },
  { value: "SG", label: "Singapore" },
  { value: "AU", label: "Australia" },
  { value: "TH", label: "Thailand" },
  { value: "MY", label: "Malaysia" },
  { value: "ID", label: "Indonesia" },
  { value: "VN", label: "Vietnam" },
  { value: "PH", label: "Philippines" },
] as const;

export const ALT_KPI_COLUMNS: DataTableColumn[] = [
  { id: "entityName", label: "Entity", width: 22, align: "left" },
  { id: "metricName", label: "KPI", width: 28, flexGrow: 1, align: "left" },
  { id: "geography", label: "Mkt", width: 6, align: "left" },
  { id: "frequency", label: "Freq", width: 9, align: "left" },
  { id: "latestValue", label: "Latest", width: 12, align: "right" },
  { id: "yoyPct", label: "YoY %", width: 10, align: "right" },
  { id: "latestDate", label: "As of", width: 11, align: "left" },
];

export const ALT_KPI_POINT_COLUMNS: DataTableColumn[] = [
  { id: "date", label: "Date", width: 12, align: "left" },
  { id: "value", label: "Value", width: 16, align: "right" },
  { id: "yoyPct", label: "YoY %", width: 12, align: "right" },
  { id: "momPct", label: "MoM %", width: 12, align: "right" },
];

/** The points table of a series that holds periods still running or yet to come: each of those says which. */
export const ALT_KPI_PENDING_POINT_COLUMNS: DataTableColumn[] = [
  ...ALT_KPI_POINT_COLUMNS,
  { id: "status", label: "Period", width: 12, align: "left" },
];

export const KPI_PENDING_LABEL: Record<CloudAltKpiPendingStatus, string> = {
  partial: "in progress",
  scheduled: "scheduled",
};

export type AltKpiSort = {
  column: "entityName" | "metricName" | "geography" | "frequency" | "latestValue" | "yoyPct" | "latestDate";
  direction: "asc" | "desc";
};

export function formatKpiValue(value: number | null | undefined, unit?: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return MISSING_VALUE;
  const u = (unit ?? "").toLowerCase();
  if (u === "percent" || u === "%" || u === "pct") {
    return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
  }
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${(value / 1_000).toFixed(1)}K`;
  return Number.isInteger(value) ? value.toLocaleString("en-US") : value.toFixed(2);
}

export function formatPctDelta(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return MISSING_VALUE;
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
}

export function sortAltKpis(rows: readonly CloudAltKpiSeries[], sort: AltKpiSort): CloudAltKpiSeries[] {
  const dir = sort.direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    switch (sort.column) {
      case "entityName": return dir * a.entityName.localeCompare(b.entityName);
      case "metricName": return dir * a.metricName.localeCompare(b.metricName);
      case "geography": return dir * (a.geography ?? "").localeCompare(b.geography ?? "");
      case "frequency": return dir * a.frequency.localeCompare(b.frequency);
      case "latestValue": return dir * ((a.latestValue ?? Number.NEGATIVE_INFINITY) - (b.latestValue ?? Number.NEGATIVE_INFINITY));
      case "yoyPct": return dir * ((a.yoyPct ?? Number.NEGATIVE_INFINITY) - (b.yoyPct ?? Number.NEGATIVE_INFINITY));
      default: return dir * (a.latestDate ?? "").localeCompare(b.latestDate ?? "");
    }
  });
}

/** The UTC calendar day of a clock reading, `YYYY-MM-DD`: the day KPI dates are compared with. */
export function kpiToday(now: number = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

function utcDay(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

/** The first day of a period stamped at its last day `lastDay`, by the series' cadence. */
function periodStart(lastDay: string, frequency: string): string {
  const year = Number(lastDay.slice(0, 4));
  const month = Number(lastDay.slice(5, 7)) - 1;
  const day = Number(lastDay.slice(8, 10));
  switch (frequency) {
    case "weekly": return utcDay(year, month, day - 6);
    case "ten_day": return utcDay(year, month, day <= 10 ? 1 : day <= 20 ? 11 : 21);
    case "monthly": return utcDay(year, month, 1);
    case "quarterly": return utcDay(year, month - 2, 1);
    default: return lastDay;
  }
}

/**
 * Whether a point is an observation on `today`, and what it is when not. A point dated after today cannot have been
 * observed: its period is still running once it has begun (the current month of a roll-up stamped at month end), and
 * is a schedule before (a lock-up calendar a year ahead). A point dated today or earlier is an observation unless the
 * service says its period is not over.
 */
export function kpiPointStatus(point: CloudAltKpiPoint, frequency: string, today: string): CloudAltKpiPendingStatus | null {
  if (point.date > today) return periodStart(point.date, frequency) <= today ? "partial" : "scheduled";
  return point.status ?? null;
}

/**
 * A series as the pane reports it on `today`: every point that is not an observation marked, and the latest value,
 * its date and its changes taken from the newest complete period. A month in progress against a whole month a year
 * earlier is not a year-on-year change, and a scheduled month is not the latest figure. The trend stays only where
 * the service measured it to that same observation. A series whose points are all observations is returned as it is.
 */
export function observedKpiSeries(series: CloudAltKpiSeries, today: string): CloudAltKpiSeries {
  const points = series.points.map((point): CloudAltKpiPoint => {
    const status = kpiPointStatus(point, series.frequency, today);
    if (status === (point.status ?? null)) return point;
    const { status: _stated, ...rest } = point;
    return status ? { ...rest, status } : rest;
  });
  const pending = points.some((point) => point.status);
  if (!pending && !(series.latestDate && series.latestDate > today)) return series;
  const latest = points
    .filter((point) => !point.status)
    .reduce<CloudAltKpiPoint | null>((newest, point) => (!newest || point.date > newest.date ? point : newest), null);
  return {
    ...series,
    points,
    latestDate: latest?.date ?? null,
    latestValue: latest?.value ?? null,
    yoyPct: latest?.yoyPct ?? null,
    momPct: latest?.momPct ?? null,
    trend: latest && series.latestDate === latest.date ? series.trend : null,
  };
}

type KpiChartPoint = { date: Date; observedAt: Date; value: number };

function chartPoint(point: CloudAltKpiPoint): KpiChartPoint {
  const date = new Date(`${point.date}T00:00:00Z`);
  return { date, observedAt: date, value: point.value };
}

function oldestFirst(points: readonly CloudAltKpiPoint[]): CloudAltKpiPoint[] {
  return [...points].sort((a, b) => a.date.localeCompare(b.date));
}

/** The observations a chart draws as the series' line, oldest first. */
export function kpiChartPoints(series: CloudAltKpiSeries | null): KpiChartPoint[] {
  if (!series) return [];
  return oldestFirst(series.points.filter((point) => !point.status)).map(chartPoint);
}

/**
 * The periods still running or yet to come, as a second line with its own name: it starts at the last observation, so
 * the two meet. Null for a series whose points are all observations.
 */
export function kpiPendingChart(series: CloudAltKpiSeries | null): { label: string; points: KpiChartPoint[] } | null {
  const pending = oldestFirst(series?.points.filter((point) => point.status) ?? []);
  if (!pending.length) return null;
  const lastObserved = kpiChartPoints(series).at(-1);
  return {
    label: pending.some((point) => point.status === "scheduled") ? "Scheduled" : "In progress",
    points: [...(lastObserved ? [lastObserved] : []), ...pending.map(chartPoint)],
  };
}

export function recentKpiPoints(series: CloudAltKpiSeries | null): CloudAltKpiPoint[] {
  if (!series) return [];
  return [...series.points].sort((a, b) => b.date.localeCompare(a.date));
}
