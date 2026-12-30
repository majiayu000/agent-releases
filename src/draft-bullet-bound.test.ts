import { expect, test } from "bun:test";
import { pickDraftBullets } from "./filter.ts";
import type { Product, Release } from "./sources/types.ts";

function release(notes: string, product: Product = "claude"): Release {
  return { product, version: "1.0.1", displayVersion: "1.0.1", title: "Example", notes, url: "" };
}

test("a full headline buffer skips the remaining release lines", () => {
  const headers = ["Plugins are now generally available", "New models available"];
  const notes = ["- Added export mode", ...headers.map(h => "- " + h),
    ...Array.from({ length: 4096 }, (_, i) => `- Added feature ${i}`)].join("\n");
  const original = String.prototype.indexOf;
  let visits = 0;
  String.prototype.indexOf = function (needle, position) {
    if (String(this) === notes && needle === "\n") visits++;
    return original.call(this, needle, position);
  };
  let result: string[];
  try { result = pickDraftBullets(release(notes), 2); }
  finally { String.prototype.indexOf = original; }
  console.log("draft source line visits:", visits);
  expect(result).toEqual(headers);
  expect(visits).toBe(3);
});

test("late headlines displace earlier features without losing order", () => {
  const notes = "- Added export mode\n- Added history panel\n- Added debug command\n- Plugins are now generally available";
  const headline = "Plugins are now generally available";
  expect(pickDraftBullets(release(notes), 2)).toEqual([headline, "Added export mode"]);
  expect(pickDraftBullets(release(notes), Infinity)).toEqual([headline, "Added export mode", "Added history panel", "Added debug command"]);
  expect(pickDraftBullets(release(notes), -1)).toEqual([headline, "Added export mode", "Added history panel"]);
  expect(pickDraftBullets(release(notes), 1.9)).toEqual([headline]);
  expect(pickDraftBullets(release(notes), 0)).toEqual([]);
  expect(pickDraftBullets(release(notes, "grok_build"), 3)).toEqual([headline]);
  expect(pickDraftBullets(release(notes, "codex_app"), 2)).toEqual(["Added export mode", "Added history panel"]);
  expect(pickDraftBullets(release("- Improve reliability\n- Improve uptime"), 1)).toEqual(["Improve reliability"]);
});
