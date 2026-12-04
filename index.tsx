import { createTickerSurfacePaneTemplate } from "gloomberb/react";
import type { GloomPlugin, PaneTemplateDef } from "gloomberb/types/plugin";
import { appRankCache, attentionCache, buildingCache, movesCache, signalsCache } from "./company-attention/client";
import { attentionHeadless } from "./company-attention/headless";
import { AppsPane, HiringPane } from "./company-attention/pane";
import { COMPANY_ATTENTION_SERIES } from "./company-attention/series";
import { socialMentionPostsCache, socialMentionsCache } from "./social-mentions/client";
import { socialMentionsHeadless } from "./social-mentions/headless";
import { socialMentionsLockNote } from "./social-mentions/lock-note";
import { socialOutliersCache } from "./social-mentions/outliers-client";
import { SOCIAL_OUTLIERS_TITLE } from "./social-mentions/outliers-model";
import { SocialMentionsPane } from "./social-mentions/pane";
import { SOCIAL_MENTION_SERIES } from "./social-mentions/series";
import { storeFootprintsCache } from "./store-footprints/client";
import { storeFootprintsHeadless } from "./store-footprints/headless";
import { StoreFootprintsPane } from "./store-footprints/pane";
import { altKpisCache } from "./alt-kpis/client";
import { altKpisHeadless } from "./alt-kpis/headless";
import { AltKpisPane } from "./alt-kpis/pane";

const CACHES = [
  attentionCache, movesCache, signalsCache, buildingCache, appRankCache,
  socialMentionsCache, socialMentionPostsCache, socialOutliersCache,
  storeFootprintsCache, altKpisCache,
];

const attentionDefs = [
  { id: "hiring", prefix: "HIRE", label: "Hiring Momentum", component: HiringPane, description: "Pro hiring momentum: weekly open roles, additions, removals, role and location mix, peer comparisons, and hiring moves.", keywords: ["hiring", "workforce", "roles", "recruitment", "surge", "freeze"] },
  { id: "apps", prefix: "APPS", label: "App Attention", component: AppsPane, description: "Pro app attention: public global app ranks, rank velocity, rating drift, company ownership and source evidence.", keywords: ["apps", "app attention", "mobile", "rank", "ratings", "developer"] },
] as const;

const attentionTemplates: PaneTemplateDef[] = attentionDefs.map((def) => ({
  id: `${def.id}-pane`,
  paneId: def.id,
  label: def.label,
  description: def.description,
  keywords: [...def.keywords],
  shortcut: { prefix: def.prefix, argPlaceholder: "ticker", argKind: "ticker", argOptional: true },
  headless: attentionHeadless(def.id),
  createInstance: (_context, options) => {
    const symbol = (options?.symbol ?? options?.arg ?? "").trim().toUpperCase();
    return {
      instanceId: `${def.id}:${symbol ? encodeURIComponent(symbol).replace(/%/g, "~") : "board"}`,
      title: symbol ? `${def.prefix} ${symbol}` : def.label,
      ...(symbol ? { binding: { kind: "fixed" as const, symbol } } : {}),
      placement: "floating",
    };
  },
}));

const socialMentionsSettings = [
  { key: "socialRange", label: "History", type: "select" as const, options: [{ value: "1y", label: "1 year" }, { value: "5y", label: "5 years" }, { value: "max", label: "Since 2012" }] },
];

export const altDataPlugin: GloomPlugin = {
  id: "alt-data-feeds",
  name: "Alternative Data Feeds",
  version: "1.0.0",
  description: "Hiring momentum, app attention, social mentions, store footprints, and operational KPIs.",
  homepage: "https://github.com/gloom-sh/gloom-alt-data",
  toggleable: true,
  targets: ["cli", "tui", "desktop", "web"],
  hosts: [],
  series: [...COMPANY_ATTENTION_SERIES, ...SOCIAL_MENTION_SERIES],
  setup(ctx) {
    for (const cache of CACHES) cache.attach(ctx.persistence);
    ctx.registerTickerResearchTab({ id: "hiring-momentum", name: "Hiring momentum", order: 38, component: HiringPane, instruments: ["equity"] });
    ctx.registerTickerResearchTab({ id: "app-attention", name: "Apps", order: 39, component: AppsPane, instruments: ["equity"] });
  },
  dispose() {
    for (const cache of CACHES) cache.reset();
  },
  panes: [
    ...attentionDefs.map((def) => ({
      id: def.id, name: def.label, icon: def.prefix[0]!, component: def.component, defaultPosition: "right" as const, defaultMode: "floating" as const,
      defaultFloatingSize: { width: 130, height: 32 }, shareItem: { ticker: true as const }, tickerFollower: true, instruments: ["equity" as const], tableExport: true as const, headless: attentionHeadless(def.id),
    })),
    {
      id: "social-mentions", reportLockNote: socialMentionsLockNote, name: "Social Mentions", icon: "B", component: SocialMentionsPane,
      defaultPosition: "right", shareItem: { ticker: true as const }, tickerFollower: true, defaultMode: "floating", defaultFloatingSize: { width: 96, height: 30 },
      tableExport: true as const, headless: socialMentionsHeadless, settings: { title: "Social Mentions", fields: socialMentionsSettings },
    },
    {
      id: "store-footprints", name: "Store Footprints", icon: "S", component: StoreFootprintsPane,
      defaultPosition: "right", tickerFollower: true, defaultMode: "floating", defaultFloatingSize: { width: 110, height: 32 },
      tableExport: true as const, headless: storeFootprintsHeadless,
    },
    {
      id: "alt-kpis", name: "Operational KPIs & SSS", icon: "K", component: AltKpisPane,
      defaultPosition: "right", tickerFollower: true, defaultMode: "floating", defaultFloatingSize: { width: 114, height: 34 },
      tableExport: true as const, headless: altKpisHeadless,
    },
  ],
  paneTemplates: [
    ...attentionTemplates,
    {
      ...createTickerSurfacePaneTemplate({
        id: "social-mentions-pane", paneId: "social-mentions", label: "Social Mentions",
        description: "Daily posts on X naming the ticker's cashtag, the day's top posts and their stance; alone, the tickers whose posts jump above their own median.",
        shortcut: "BUZZ", keywords: ["social", "mentions", "x", "twitter", "buzz", "sentiment", "stance", "cashtag", "outliers"],
        withoutTickerTitle: SOCIAL_OUTLIERS_TITLE,
      }),
      headless: socialMentionsHeadless,
    },
    {
      id: "store-footprints-pane", paneId: "store-footprints", label: "Store Footprints",
      description: "Physical retail and restaurant store counts, 30-day openings and closures, ratings, and branch directories.",
      keywords: ["stores", "footprints", "locations", "branches", "retail", "restaurants", "openings", "osm", "asia"],
      shortcut: { prefix: "STORES", argKind: "text", argPlaceholder: "Ticker or brand", argOptional: true },
      headless: storeFootprintsHeadless,
      createInstance: (_context, options) => ({ placement: "floating", params: { query: options?.arg?.trim() ?? "" } }),
    },
    {
      id: "alt-kpis-pane", paneId: "alt-kpis", label: "Operational KPIs & SSS",
      description: "High-frequency operational KPIs, monthly same-store sales, unit deliveries, and sector demand series.",
      keywords: ["kpi", "akpi", "sss", "same-store", "monthly", "sales", "deliveries", "traffic", "asia", "altdata"],
      shortcut: { prefix: "AKPI", argKind: "text", argPlaceholder: "Ticker or entity", argOptional: true },
      headless: altKpisHeadless,
      createInstance: (_context, options) => ({ placement: "floating", params: { query: options?.arg?.trim() ?? "" } }),
    },
  ],
};

export default altDataPlugin;
