import { expect, test } from "bun:test";
import { fetchCodexSince, fetchLatestCodex } from "./sources/codex.ts";

function row(patch: number, prerelease = false) {
  return {
    tag_name: `rust-v1.2.${patch}`,
    name: null,
    body: `Editor release ${patch}`,
    html_url: `https://example.invalid/releases/${patch}`,
    prerelease,
  };
}

async function mockPages<T>(pages: ReturnType<typeof row>[][], run: () => Promise<T>): Promise<T> {
  const oldFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    expect(url.hostname).toBe("api.github.com");
    const page = Number(url.searchParams.get("page"));
    return { ok: true, status: 200, json: async () => pages[page - 1] ?? [] };
  }) as typeof fetch;
  try { return await run(); } finally { globalThis.fetch = oldFetch; }
}

test("history retains only rows newer than the requested release", async () => {
  const pages = [
    Array.from({ length: 30 }, (_, i) => row(59 - i)),
    Array.from({ length: 30 }, (_, i) => row(29 - i)),
  ];
  const originalPush = Array.prototype.push;
  let retained = 0;
  Array.prototype.push = function (...items: unknown[]) {
    for (const item of items) {
      if (item && typeof item === "object" && "tag_name" in item) retained++;
    }
    return originalPush.apply(this, items);
  };
  try {
    const result = await mockPages(pages, () => fetchCodexSince("rust-v1.2.27"));
    expect(result).toEqual(Array.from({ length: 32 }, (_, i) => {
      const patch = i + 28;
      return {
        product: "codex", version: `rust-v1.2.${patch}`, displayVersion: `1.2.${patch}`,
        title: `Codex rust-v1.2.${patch}`, notes: `Editor release ${patch}`,
        url: `https://example.invalid/releases/${patch}`,
      };
    }));
  } finally { Array.prototype.push = originalPush; }
  console.log("retained stable release rows:", retained);
  expect(retained).toBe(32);
});

test("history keeps later newer rows on the boundary page and handles seed or empty results", async () => {
  const rows = [[row(9), row(5), row(8), row(7, true), row(4)]];
  await mockPages(rows, async () => {
    expect((await fetchCodexSince("rust-v1.2.5")).map(r => r.version)).toEqual(["rust-v1.2.8", "rust-v1.2.9"]);
    expect(await fetchCodexSince("rust-v1.2.10")).toEqual([]);
    expect((await fetchLatestCodex())?.version).toBe("rust-v1.2.9");
    await expect(fetchCodexSince("rust-v1.2.0")).rejects.toThrow("incomplete release history");
  });
});
