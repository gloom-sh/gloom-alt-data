import { useCallback, useMemo } from "react";
import {
  CompositeChart,
  DataTableStackView,
  PaneStatusBody,
  QueryBar,
  StatGrid,
  usePaneNoticeFooter,
  usePaneStatusLinkFooter,
  useQueryBarSearch,
  type DataTableCell,
  type DataTableColumn,
  type QueryBarFilter,
} from "gloomberb/components";
import { staticSeries } from "gloomberb/components";
import { useAsyncResource, useAutoRefresh, usePluginPaneState, useShortcut } from "gloomberb/react";
import { usePaneInstance } from "gloomberb/react";
import { usePaneTickerIdentity } from "gloomberb/react";
import { colors } from "gloomberb/theme";
import type { PaneProps } from "gloomberb/types/plugin";
import { Box } from "gloomberb/ui";
import { isPlainKey } from "gloomberb/utils";
import { useCloudAccessFooter } from "gloomberb/cloud";
import { listingIdentity } from "gloomberb/utils";
import { loadAltKpis } from "./client";
import {
  ALT_KPI_COLUMNS,
  ALT_KPI_COUNTRY_OPTIONS,
  ALT_KPI_PENDING_POINT_COLUMNS,
  ALT_KPI_POINT_COLUMNS,
  KPI_PENDING_LABEL,
  formatKpiValue,
  formatPctDelta,
  kpiChartPoints,
  kpiPendingChart,
  kpiToday,
  observedKpiSeries,
  pctDeltaSign,
  recentKpiPoints,
  sortAltKpis,
  type AltKpiSort,
  type KpiPoint,
  type KpiSeries,
} from "./model";

const PANELS = [{ id: "main" }];

function renderSeriesCell(row: KpiSeries, column: DataTableColumn, _index: number, state: { selected: boolean }): DataTableCell {
  const text =
    column.id === "entityName" ? row.entityName
      : column.id === "metricName" ? row.metricName
      : column.id === "geography" ? (row.geography || "-")
      : column.id === "frequency" ? row.frequency
      : column.id === "latestValue" ? formatKpiValue(row.latestValue, row.unit)
      : column.id === "yoyPct" ? formatPctDelta(row.yoyPct)
      : (row.latestDate ?? "-");
  if (state.selected) return { text, color: colors.selectedText };
  if (column.id === "yoyPct") {
    if (row.yoyPct == null || !Number.isFinite(row.yoyPct)) return { text, color: colors.textMuted };
    const sign = pctDeltaSign(row.yoyPct);
    return { text, color: sign > 0 ? colors.positive : sign < 0 ? colors.negative : colors.text };
  }
  return { text, color: column.id === "geography" || column.id === "frequency" || column.id === "latestDate" ? colors.textMuted : colors.text };
}

function renderPointCell(unit: string) {
  return (row: KpiPoint, column: DataTableColumn, _index: number, state: { selected: boolean }): DataTableCell => {
    // A period still running has no change to state: a few days of a month against a whole month is not one.
    const running = row.status === "partial";
    const text =
      column.id === "date" ? row.date
        : column.id === "value" ? formatKpiValue(row.value, unit)
        : column.id === "yoyPct" ? formatPctDelta(running ? null : row.yoyPct)
        : column.id === "momPct" ? formatPctDelta(running ? null : row.momPct)
        : row.status ? KPI_PENDING_LABEL[row.status] : "";
    if (state.selected) return { text, color: colors.selectedText };
    // A period that is not an observation yet reads as context, without the colour of a measured change.
    if (row.status) return { text, color: colors.textMuted };
    if (column.id === "yoyPct") {
      if (row.yoyPct == null || !Number.isFinite(row.yoyPct)) return { text, color: colors.textMuted };
      const sign = pctDeltaSign(row.yoyPct);
      return { text, color: sign > 0 ? colors.positive : sign < 0 ? colors.negative : colors.text };
    }
    return { text, color: column.id === "momPct" ? colors.textMuted : colors.text };
  };
}

/**
 * What the chart draws of a series: its observations as one line, and any period still running or yet to come as a
 * second, muted line the legend names (`Scheduled`, `In progress`), so a forward calendar never reads as history.
 *
 * That second line is the dashed one, and the order of the two is what makes it so. The app's chart has no dashed
 * kind of series (`style` names the mark: line, area, columns). It tells the lines of one plot apart by more than
 * colour: the first is drawn solid and the second with its dashed cue, in the plot and in the legend, and with its own
 * mark where a terminal draws the chart in cells. The observations are listed first even when the series has none
 * yet, so the pending line is the second line of every chart that has one.
 */
function useKpiChartSeries(series: KpiSeries | null, label: string) {
  return useMemo(() => {
    if (!series) return { drawable: false, chart: [] };
    const observed = kpiChartPoints(series);
    const pending = kpiPendingChart(series);
    return {
      // A line needs two points: the observations, or the last of them and what is scheduled after it.
      drawable: observed.length > 1 || (pending?.points.length ?? 0) > 1,
      chart: [
        staticSeries(observed, { id: series.seriesId, label, color: colors.borderFocused, style: "line", calendarSpaced: true }),
        ...(pending ? [staticSeries(pending.points, { id: `${series.seriesId}:pending`, label: pending.label, color: colors.textMuted, style: "line", calendarSpaced: true })] : []),
      ],
    };
  }, [series, label]);
}

function SeriesDetail({ item, width, height, focused }: { item: KpiSeries; width: number; height: number; focused: boolean }) {
  const points = useMemo(() => recentKpiPoints(item), [item]);
  const { drawable, chart: chartSeries } = useKpiChartSeries(item, item.metricName);
  const chartHeight = height >= 16 ? Math.max(5, Math.min(11, Math.floor(height * 0.36))) : 0;
  const pending = points.some((point) => point.status);
  // The row the table marks is the latest observation: scheduled and running periods sit above it. A latest period
  // with no number has no row here, nor has one older than the points sent: then no row is marked, where the table
  // would otherwise mark its first, a period still to come or the numeric period before the latest.
  const latestIndex = points.findIndex((point) => !point.status && point.date === item.latestDate);
  return (
    <DataTableStackView<KpiPoint, DataTableColumn>
      focused={focused}
      rootWidth={width}
      rootHeight={height}
      emptyStateTitle="No observations recorded yet."
      columns={pending ? ALT_KPI_PENDING_POINT_COLUMNS : ALT_KPI_POINT_COLUMNS}
      items={points}
      freezeFirstColumn
      getItemKey={(row) => row.date}
      renderCell={renderPointCell(item.unit)}
      resetScrollKey={item.seriesId}
      selection={latestIndex >= 0 ? { kind: "index", selectedIndex: latestIndex, onChange: () => undefined } : { kind: "none" }}
      sortColumnId="date"
      sortDirection="desc"
      detailOpen={false}
      onBack={() => undefined}
      detailContent={null}
      rootBefore={
        <Box flexDirection="column" flexShrink={0}>
          <StatGrid
            width={width}
            items={[
              { id: "latest", label: "Latest", value: formatKpiValue(item.latestValue, item.unit), detail: item.latestDate ?? undefined },
              { id: "yoy", label: "YoY", value: formatPctDelta(item.yoyPct), detail: item.trend ?? undefined },
              { id: "freq", label: "Cadence", value: item.frequency, detail: item.geography || undefined },
              { id: "unit", label: "Unit", value: item.unit },
            ]}
          />
          {chartHeight > 0 && drawable ? (
            <CompositeChart width={width} height={chartHeight} panels={PANELS} series={chartSeries} />
          ) : null}
        </Box>
      }
    />
  );
}

export function AltKpisPane({ width, height, focused }: Pick<PaneProps, "width" | "height" | "focused">) {
  const { ticker } = usePaneTickerIdentity();
  const listing = listingIdentity(ticker?.metadata.ticker);
  const paneParams = usePaneInstance()?.params;
  const initialQuery = typeof paneParams?.query === "string" ? paneParams.query : "";
  const [query, setQuery] = usePluginPaneState<string>("alt-kpis:query", initialQuery);
  const [country, setCountry] = usePluginPaneState<string>("alt-kpis:country", "");
  const [sort, setSort] = usePluginPaneState<AltKpiSort>("alt-kpis:sort", { column: "latestDate", direction: "desc" });
  const [selectedId, setSelectedId] = usePluginPaneState<string | null>("alt-kpis:selected", null);
  const [openId, setOpenId] = usePluginPaneState<string | null>("alt-kpis:open", null);

  const search = useQueryBarSearch();
  const activeTerm = query.trim() || listing?.symbol || "";
  const loader = useCallback(
    (force: boolean) => loadAltKpis({
      ...(activeTerm ? { q: activeTerm } : {}),
      ...(country ? { country } : {}),
      limit: 40,
    }, force),
    [activeTerm, country],
  );
  const resource = useAsyncResource(loader);
  const data = resource.data?.payload ?? null;

  useAutoRefresh(resource.updatedAt, resource.load);
  useShortcut((event) => {
    if (!focused || search.active) return;
    if (isPlainKey(event, "r")) { event.preventDefault(); void resource.reload(); }
  });

  const filters = useMemo<QueryBarFilter[]>(() => [
    {
      id: "country",
      label: "Market",
      value: country,
      defaultValue: "",
      options: ALT_KPI_COUNTRY_OPTIONS,
      onChange: (value: string) => { setCountry(value); setOpenId(null); },
    },
  ], [country, setCountry, setOpenId]);

  const accessFooter = useCloudAccessFooter({
    delayLabel: "preview",
    showDelayLabel: false,
    focused,
    degraded: (data?.locked ?? 0) > 0,
    segmentId: "alt-kpis-access",
    placement: "alt-kpis-footer",
  });

  usePaneNoticeFooter({
    registrationId: "alt-kpis:notices",
    focused,
    notices: resource.data?.refreshError ? [resource.data.refreshError] : [],
  });

  // Latest values, dates and changes are those of each series' newest complete period, whatever the service sent.
  const todayUtc = kpiToday();
  const rows = useMemo(
    () => (data ? sortAltKpis(data.series.map((series) => observedKpiSeries(series, todayUtc)), sort) : []),
    [data, sort, todayUtc],
  );
  const selectedIndex = Math.max(0, rows.findIndex((r) => r.seriesId === selectedId));
  const selectedSeries = rows[selectedIndex] ?? rows[0] ?? null;
  const openSeries = rows.find((r) => r.seriesId === openId) ?? null;

  const { drawable: previewDrawable, chart: previewChartSeries } = useKpiChartSeries(
    selectedSeries,
    selectedSeries ? `${selectedSeries.entityName} · ${selectedSeries.metricName}` : "",
  );
  const chartHeight = height >= 18 ? Math.max(5, Math.min(10, Math.floor(height * 0.3))) : 0;

  // The newest observation on the board: a schedule's last month is not when the data is from.
  const asOfDay = rows.reduce<string | null>((newest, row) => (row.latestDate && (!newest || row.latestDate > newest) ? row.latestDate : newest), null);

  usePaneStatusLinkFooter({
    registrationId: "alt-kpis",
    focused,
    loading: resource.loading,
    error: resource.error,
    url: null,
    info: [
      ...(asOfDay && asOfDay !== todayUtc ? [{ id: "asof", parts: [{ text: `as of ${asOfDay}`, tone: "muted" as const }] }] : []),
      ...(accessFooter.segment ? [accessFooter.segment] : []),
    ],
  });

  return (
    <Box flexDirection="column" width={width} height={height}>
      <QueryBar
        width={width}
        search={{
          value: query,
          onChange: (val) => { setQuery(val); setOpenId(null); },
          placeholder: ["Filter ticker or KPI entity", "Ticker or entity"],
          focused,
          ...search.searchProps,
        }}
        filters={filters}
      />
      <PaneStatusBody
        loading={resource.loading && !data}
        error={!data ? resource.error : null}
        subject="operational KPIs"
        empty={!resource.loading && !resource.error && !!data && rows.length === 0}
        emptyTitle="No operational KPI series matched this filter."
      >
        {data ? (
          <DataTableStackView<KpiSeries, DataTableColumn>
            focused={focused && !search.active}
            rootWidth={width}
            rootHeight={Math.max(4, height - 1)}
            emptyStateTitle="No KPI series."
            columns={ALT_KPI_COLUMNS}
            items={rows}
            freezeFirstColumn
            getItemKey={(row) => row.seriesId}
            renderCell={renderSeriesCell}
            resetScrollKey={`${activeTerm}:${country}`}
            selection={{
              kind: "index",
              selectedIndex: rows.length ? selectedIndex : -1,
              onChange: (idx) => setSelectedId(rows[idx]?.seriesId ?? null),
            }}
            onActivate={(row) => setOpenId(row.seriesId)}
            detailOpen={Boolean(openSeries)}
            onBack={() => setOpenId(null)}
            detailTitle={openSeries ? `${openSeries.entityName} · ${openSeries.metricName}` : undefined}
            detailContent={openSeries ? <SeriesDetail item={openSeries} width={width} height={Math.max(4, height - 3)} focused={focused && !search.active} /> : null}
            sortColumnId={sort.column}
            sortDirection={sort.direction}
            onHeaderClick={(col) => setSort((cur) => ({
              column: col as AltKpiSort["column"],
              direction: cur.column === col && cur.direction === "desc" ? "asc" : "desc",
            }))}
            rootBefore={
              <Box flexDirection="column" flexShrink={0}>
                {selectedSeries ? (
                  <StatGrid
                    width={width}
                    items={[
                      { id: "entity", label: "Selected", value: selectedSeries.entityName, detail: selectedSeries.primarySymbol ?? undefined },
                      { id: "latest", label: selectedSeries.metricName, value: formatKpiValue(selectedSeries.latestValue, selectedSeries.unit), detail: selectedSeries.latestDate ?? undefined },
                      { id: "yoy", label: "YoY", value: formatPctDelta(selectedSeries.yoyPct), detail: selectedSeries.trend ?? undefined },
                    ]}
                  />
                ) : null}
                {chartHeight > 0 && previewDrawable ? (
                  <CompositeChart width={width} height={chartHeight} panels={PANELS} series={previewChartSeries} />
                ) : null}
              </Box>
            }
          />
        ) : null}
      </PaneStatusBody>
    </Box>
  );
}
