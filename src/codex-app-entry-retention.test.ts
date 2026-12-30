import { expect, test } from "bun:test";
import { parseCodexAppEntries } from "./sources/codex-app.ts";
import type { Release } from "./sources/types.ts";

const entry = (id: string, build: string, notes: string) =>
  `<li id="${id}" data-codex-topics="codex-app"><h3>Codex App ${build}</h3><article><p>${notes}</p></article></li>`;

test("ordinary changelog entries are retained only in the result collection", () => {
  const ids = Array.from({ length: 365 }, (_, i) => {
    const day = new Date(Date.UTC(2027, 0, 1) - i * 86_400_000).toISOString().slice(0, 10);
    return `codex-${day}-app`;
  });
  const html = ids.map((id, i) => entry(id, `26.${1200 - i}`, `Editor feature ${i}.`)).join("\n");
  const push = Array.prototype.push;
  let releaseInsertions = 0;
  let releases: Release[];
  // Measure collection slots at the actual offline HTML parser entry point.
  Array.prototype.push = function (...items: unknown[]) {
    for (const item of items) {
      if (item && typeof item === "object" && "product" in item && item.product === "codex_app") {
        releaseInsertions++;
      }
    }
    return push.apply(this, items);
  };
  try {
    releases = parseCodexAppEntries(html);
  } finally {
    Array.prototype.push = push;
  }
  expect(releases).toEqual(ids.map((id, i) => ({
    product: "codex_app",
    version: id,
    displayVersion: `26.${1200 - i}`,
    title: "Codex App",
    notes: `- Editor feature ${i}.`,
    url: `https://developers.openai.com/codex/changelog#${id}`,
  })));
  console.log("release collection insertions:", releaseInsertions);
  expect(releaseInsertions).toBe(ids.length);
});

test("duplicate entries keep the first release in document order and still validate notes", () => {
  const first = entry("codex-2026-12-08-app", "26.1208", "First notes");
  const repeated = entry("codex-2026-12-08-app", "26.1208", "Later duplicate notes");
  const older = entry("codex-2026-12-07-app", "26.1207", "Older notes");
  expect(parseCodexAppEntries(first + repeated + older).map(r => [r.version, r.notes])).toEqual([
    ["codex-2026-12-08-app", "- First notes"],
    ["codex-2026-12-07-app", "- Older notes"],
  ]);
  expect(() => parseCodexAppEntries(first + entry("codex-2026-12-08-app", "26.1208", " ")))
    .toThrow("empty notes for codex-2026-12-08-app");
});
