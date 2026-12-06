import type { CloudAltKpiPendingStatus, CloudAltKpiPoint, CloudAltKpiSeries } from "../api/altdata";
import type { DataTableColumn } from "gloomberb/components";
import { MISSING_VALUE } from "gloomberb/utils";
import { formatPlainNumber, formatSignedFixed, roundToDecimals, roundedSign } from "../signed";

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

/** A point as the pane reads it once `observedKpiSeries` has judged it: `status` only where it is not an observation. */
export type KpiPoint = Omit<CloudAltKpiPoint, "status" | "periodStatus"> & { status?: CloudAltKpiPendingStatus };

/** A series as the pane reads it: its points judged, and its latest value, date and changes those of an observation. */
export type KpiSeries = Omit<CloudAltKpiSeries, "points"> & { points: KpiPoint[] };

export type AltKpiSort = {
  column: "entityName" | "metricName" | "geography" | "frequency" | "latestValue" | "yoyPct" | "latestDate";
  direction: "asc" | "desc";
};

export function formatKpiValue(value: number | null | undefined, unit?: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return MISSING_VALUE;
  const u = (unit ?? "").toLowerCase();
  if (u === "percent" || u === "%" || u === "pct") {
    return formatPctDelta(value);
  }
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${roundToDecimals(value / 1_000_000_000, 2).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${roundToDecimals(value / 1_000_000, 2).toFixed(2)}M`;
  if (abs >= 10_000) return `${roundToDecimals(value / 1_000, 1).toFixed(1)}K`;
  return Number.isInteger(value) ? formatPlainNumber(value, 0) : roundToDecimals(value, 2).toFixed(2);
}

export function formatPctDelta(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return MISSING_VALUE;
  return `${formatSignedFixed(value, 1)}%`;
}

export function pctDeltaSign(value: number | null | undefined): -1 | 0 | 1 {
  return roundedSign(value, 1);
}

export function sortAltKpis(rows: readonly KpiSeries[], sort: AltKpiSort): KpiSeries[] {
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
 * The standing on `today` of a period the service says nothing of, from its date and the series' cadence alone. A
 * point is stamped at the last day of its period, and a period is over only once that day has ended: read on the
 * 31st, a month-end roll-up still lacks the 31st. So a point is an observation from the day after its date. Until
 * then its period is running once it has begun (the current month of a monthly roll-up) and is a schedule before (a
 * lock-up calendar a year ahead). Daily and event points cover the day they are dated.
 */
function datedPeriodStatus(lastDay: string, frequency: string, today: string): CloudAltKpiPendingStatus | null {
  if (lastDay < today) return null;
  return periodStart(lastDay, frequency) <= today ? "partial" : "scheduled";
}

/**
 * Whether a point is an observation on `today` (null), and what it is when not. What the service states of the
 * point's period is taken as stated, under either key and whatever the point's date: a month-end point it marks
 * `scheduled` stays a schedule after the month has begun, and one it marks `complete` is an observation. Only a point
 * it says nothing of is judged here, by `datedPeriodStatus`.
 */
export function kpiPointStatus(point: Pick<CloudAltKpiPoint, "date" | "status" | "periodStatus">, frequency: string, today: string): CloudAltKpiPendingStatus | null {
  const stated = point.status ?? point.periodStatus;
  if (stated === "complete") return null;
  if (stated === "partial" || stated === "scheduled") return stated;
  return datedPeriodStatus(point.date, frequency, today);
}

/**
 * A series as the pane reports it on `today`: every point that is not an observation marked, and the latest value,
 * its date and its changes those of the newest complete period. A month in progress against a whole month a year
 * earlier is not a year-on-year change, and a scheduled month is not the latest figure.
 *
 * The latest date the service names stands when it is an observation: it reads the whole series, while the points
 * are a window and hold numbers only. So a complete period reported with no number (a month marked suspended) keeps
 * its date and shows no value, no change and no trend: those of the numeric period before it are not its own, whether
 * or not the payload carries periods still to come. Only a latest that is not an observation (the date of a pending
 * point, or with no point to judge a date whose period could still be running) is replaced, by the newest observed
 * point and its own changes. The trend then goes: the service measured it to another date.
 */
export function observedKpiSeries(series: CloudAltKpiSeries, today: string): KpiSeries {
  const points = series.points.map((point): KpiPoint => {
    const { status: _status, periodStatus: _periodStatus, ...rest } = point;
    const status = kpiPointStatus(point, series.frequency, today);
    return status ? { ...rest, status } : rest;
  });
  const stated = series.latestDate;
  const statedPoint = stated ? points.find((point) => point.date === stated) : undefined;
  const statedIsObservation = stated !== null
    && (statedPoint ? !statedPoint.status : datedPeriodStatus(stated, series.frequency, today) === null);
  if (statedIsObservation) {
    return series.latestValue === null ? { ...series, points, yoyPct: null, momPct: null, trend: null } : { ...series, points };
  }
  const latest = points
    .filter((point) => !point.status)
    .reduce<KpiPoint | null>((newest, point) => (!newest || point.date > newest.date ? point : newest), null);
  return {
    ...series,
    points,
    latestDate: latest?.date ?? null,
    latestValue: latest?.value ?? null,
    yoyPct: latest?.yoyPct ?? null,
    momPct: latest?.momPct ?? null,
    trend: null,
  };
}

type KpiChartPoint = { date: Date; observedAt: Date; value: number };

function chartPoint(point: KpiPoint): KpiChartPoint {
  const date = new Date(`${point.date}T00:00:00Z`);
  return { date, observedAt: date, value: point.value };
}

function oldestFirst(points: readonly KpiPoint[]): KpiPoint[] {
  return [...points].sort((a, b) => a.date.localeCompare(b.date));
}

/** The observations a chart draws as the series' line, oldest first. */
export function kpiChartPoints(series: KpiSeries | null): KpiChartPoint[] {
  if (!series) return [];
  return oldestFirst(series.points.filter((point) => !point.status)).map(chartPoint);
}

/**
 * The periods still running or yet to come, as a second line with its own name: it starts at the last observation, so
 * the two meet. Null for a series whose points are all observations.
 */
export function kpiPendingChart(series: KpiSeries | null): { label: string; points: KpiChartPoint[] } | null {
  const pending = oldestFirst(series?.points.filter((point) => point.status) ?? []);
  if (!pending.length) return null;
  const lastObserved = kpiChartPoints(series).at(-1);
  return {
    label: pending.some((point) => point.status === "scheduled") ? "Scheduled" : "In progress",
    points: [...(lastObserved ? [lastObserved] : []), ...pending.map(chartPoint)],
  };
}

export function recentKpiPoints(series: KpiSeries | null): KpiPoint[] {
  if (!series) return [];
  return [...series.points].sort((a, b) => b.date.localeCompare(a.date));
}
