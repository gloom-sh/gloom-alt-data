import { expect, test } from "bun:test";
import altDataPlugin from "./index";

test("exports all 5 alt-data panes", () => {
  expect(altDataPlugin.id).toBe("alt-data-feeds");
  expect(altDataPlugin.panes?.map((p) => p.id)).toEqual(["hiring", "apps", "social-mentions", "store-footprints", "alt-kpis"]);
});
