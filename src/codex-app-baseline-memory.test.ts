import { expect, test } from "bun:test";
import { fetchCodexAppSince } from "./sources/codex-app.ts";
import type { Release } from "./sources/types.ts";

const ids = Array.from({ length: 365 }, (_, i) =>
  `codex-${new Date(Date.UTC(2027, 0, 1) - i * 86_400_000).toISOString().slice(0, 10)}-app`
);
const entry = (id: string, build: string | null, i: number) =>
  `<li id="${id}" data-codex-topics="codex-app"><h3>Codex App ${build ?? "announcement"}</h3><article><p>Editor feature ${i}.</p></article></li>`;

async function withHtml<T>(html: string, run: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    expect(String(input)).toBe("https://developers.openai.com/codex/changelog");
    return new Response(html);
  }) as typeof fetch;
  try { return await run(); } finally { globalThis.fetch = original; }
}

function expected(i: number, build: string, previous?: string): Release {
  return {
    product: "codex_app",
    version: ids[i]!,
    displayVersion: build,
    title: "Codex App",
    notes: `- Editor feature ${i}.`,
    url: `https://developers.openai.com/codex/changelog#${ids[i]}`,
    ...(previous === undefined ? {} : { previousAppBuild: previous }),
  };
}

test("Codex App history copies only newer records, not the unused baseline suffix", async () => {
  // The parser's existing year-sized synthetic feed, with a recent cursor and
  // three announcements before the nearest older numbered build.
  const cursor = 4;
  const html = ids.map((id, i) => entry(id, i >= cursor && i < cursor + 3 ? null : `26.${1200 - i}`, i)).join("\n");
  const original = Array.prototype.slice;
  let copiedEntries = 0;
  let result: Release[];
  Array.prototype.slice = function (start?: number, end?: number) {
    const slice = original.call(this, start, end);
    if (this[0]?.product === "codex_app") copiedEntries += slice.length;
    return slice;
  };
  try {
    result = await withHtml(html, () => fetchCodexAppSince(ids[cursor]!));
  } finally { Array.prototype.slice = original; }
  expect(result).toEqual([
    expected(3, "26.1197", "26.1193"),
    expected(2, "26.1198", "26.1197"),
    expected(1, "26.1199", "26.1198"),
    expected(0, "26.1200", "26.1199"),
  ]);
  console.log("copied release references:", copiedEntries);
  expect(copiedEntries).toBe(cursor);
});

test("Codex App baseline still prefers numbered cursor and leaves unknown baseline absent", async () => {
  const numbered = [
    entry(ids[0]!, "26.1200", 0),
    entry(ids[1]!, "26.1199", 1),
    entry(ids[2]!, "26.1198", 2),
  ].join("\n");
  await withHtml(numbered, async () => {
    expect(await fetchCodexAppSince(ids[1]!)).toEqual([expected(0, "26.1200", "26.1199")]);
    expect(await fetchCodexAppSince(ids[0]!)).toEqual([]);
  });
  const announcements = [
    entry(ids[0]!, "26.1200", 0),
    entry(ids[1]!, null, 1),
    entry(ids[2]!, null, 2),
  ].join("\n");
  await withHtml(announcements, async () => {
    expect(await fetchCodexAppSince(ids[1]!)).toEqual([expected(0, "26.1200")]);
  });
});
