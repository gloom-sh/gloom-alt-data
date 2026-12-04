import { isUsListingExchange, normalizeSymbol, parsePublicTickerKey } from "gloomberb/utils";
import type { CloudJobsPostingDetail } from "./jobs";
import { cloudRequest } from "gloomberb/cloud";
import type { CloudAltKpisParams, CloudAltKpisPayload, CloudAltStoresParams, CloudAltStoresPayload } from "./altdata";
import type { AppAttentionFilter, AppAttentionPayload, AppRankPayload } from "./app-attention";
import type { HiringBoard, HiringBuildingBoard, HiringBuildingFilter, HiringCompanyBuilding, HiringCompanyMoves, HiringCompanySignals, HiringMovesBoard, HiringMovesFilter, HiringPayload, HiringSignalGroup, HiringSignalsBoard, HiringSignalsFilter } from "./hiring";
import type { CloudSocialOutliersParams, SocialMentionDayPosts, SocialMentionsPayload, SocialMentionsRange, SocialOutliersPayload } from "./social-mentions";

function queryPath(base: string, params: Record<string, unknown>, { skipEmpty = false } = {}): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const s = String(v);
    if (skipEmpty && s === "") continue;
    sp.set(k, s);
  }
  const qs = sp.toString();
  return qs ? `${base}?${qs}` : base;
}

function timeoutInit(ms: number, signal?: AbortSignal): RequestInit {
  const timeout = AbortSignal.timeout(ms);
  return { signal: signal ? AbortSignal.any([signal, timeout]) : timeout };
}

function normalizeIssuerResearchTicker(ticker: string): string {
  const parsed = parsePublicTickerKey(ticker);
  return isUsListingExchange(parsed.exchange) ? parsed.symbol : normalizeSymbol(ticker);
}

export const altApi = {
  getCloudJobsPosting: (ticker: string, posting: { id: number } | { externalId: string }): Promise<CloudJobsPostingDetail> =>
    cloudRequest(queryPath(`/cloud/jobs/${encodeURIComponent(normalizeIssuerResearchTicker(ticker))}/posting`, "id" in posting ? { id: posting.id } : { externalId: posting.externalId })),
  getCloudHiring: (symbol?: string, query: { limit?: number; offset?: number } = {}, signal?: AbortSignal): Promise<HiringBoard | HiringPayload> =>
    cloudRequest(symbol ? `/cloud/hiring/${encodeURIComponent(symbol)}` : queryPath("/cloud/hiring", { limit: query.limit ?? 100, offset: query.offset ?? 0 }), signal ? { signal } : undefined),
  getCloudHiringMoves: (symbol?: string, query: { limit?: number; offset?: number; signal?: HiringMovesFilter } = {}, signal?: AbortSignal): Promise<HiringMovesBoard | HiringCompanyMoves> =>
    cloudRequest(symbol ? `/cloud/hiring/moves/${encodeURIComponent(symbol)}` : queryPath("/cloud/hiring/moves", { limit: query.limit ?? 100, offset: query.offset ?? 0, signal: query.signal ?? "moves" }), signal ? { signal } : undefined),
  getCloudHiringSignals: (group: HiringSignalGroup, query: { limit?: number; offset?: number; kind?: HiringSignalsFilter } = {}, signal?: AbortSignal): Promise<HiringSignalsBoard> =>
    cloudRequest(queryPath(`/cloud/hiring/signals/${group}`, { limit: query.limit ?? 100, offset: query.offset ?? 0, kind: query.kind ?? "all" }), signal ? { signal } : undefined),
  getCloudHiringCompanySignals: (symbol: string, signal?: AbortSignal): Promise<HiringCompanySignals> =>
    cloudRequest(`/cloud/hiring/signals/company/${encodeURIComponent(symbol)}`, signal ? { signal } : undefined),
  getCloudHiringBuilding: (query: { limit?: number; offset?: number; dimension?: HiringBuildingFilter } = {}, signal?: AbortSignal): Promise<HiringBuildingBoard> =>
    cloudRequest(queryPath("/cloud/hiring/building", { limit: query.limit ?? 100, offset: query.offset ?? 0, dimension: query.dimension ?? "all" }), signal ? { signal } : undefined),
  getCloudHiringCompanyBuilding: (symbol: string, signal?: AbortSignal): Promise<HiringCompanyBuilding> =>
    cloudRequest(`/cloud/hiring/building/${encodeURIComponent(symbol)}`, signal ? { signal } : undefined),
  getCloudAppRankHistory: (store: "app-store" | "google-play", appId: string, query: AppAttentionFilter = {}, signal?: AbortSignal): Promise<AppRankPayload> =>
    cloudRequest(queryPath(`/cloud/app-attention/app/${store}/${encodeURIComponent(appId)}`, query as Record<string, unknown>), signal ? { signal } : undefined),
  getCloudAppAttention: (query: AppAttentionFilter = {}, signal?: AbortSignal): Promise<AppAttentionPayload> => {
    const { symbol, ...filters } = query;
    return cloudRequest(queryPath(`/cloud/app-attention/${symbol ? encodeURIComponent(symbol) : "board"}`, filters as Record<string, unknown>), signal ? { signal } : undefined);
  },
  getCloudSocialMentions: (symbol: string, range: SocialMentionsRange = "1y"): Promise<SocialMentionsPayload> =>
    cloudRequest(queryPath("/cloud/social-mentions", { symbol, range }), timeoutInit(30_000)),
  getCloudSocialMentionPosts: (symbol: string, day: string): Promise<SocialMentionDayPosts> =>
    cloudRequest(queryPath("/cloud/social-mentions/posts", { symbol, day }), timeoutInit(30_000)),
  getCloudSocialOutliers: (params: CloudSocialOutliersParams = {}, options?: { signal?: AbortSignal }): Promise<SocialOutliersPayload> =>
    cloudRequest(queryPath("/cloud/social-mentions/outliers", { window: params.window || undefined, minPosts: params.minPosts || undefined, cap: params.cap || undefined, limit: params.limit || undefined }), timeoutInit(30_000, options?.signal)),
  getCloudAltStores: (params: CloudAltStoresParams = {}, options?: { signal?: AbortSignal }): Promise<CloudAltStoresPayload> =>
    cloudRequest(queryPath("/cloud/altdata/stores", params as Record<string, unknown>, { skipEmpty: true }), timeoutInit(30_000, options?.signal)),
  getCloudAltKpis: (params: CloudAltKpisParams = {}, options?: { signal?: AbortSignal }): Promise<CloudAltKpisPayload> =>
    cloudRequest(queryPath("/cloud/altdata/kpis", params as Record<string, unknown>, { skipEmpty: true }), timeoutInit(30_000, options?.signal)),
};
