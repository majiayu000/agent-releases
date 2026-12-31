import { expect, test } from "bun:test";
import { selectRadarCandidate } from "./filter.ts";
import { fetchClaudeSince, fetchLatestClaude } from "./sources/claude.ts";

function row(patch: number, prerelease = false) {
  return {
    tag_name: `v2.0.${patch}`, name: null,
    body: `Release note number ${patch} with a sufficiently long official description.`,
    html_url: `https://example.invalid/releases/${patch}`, prerelease,
  };
}
async function mockPages<T>(pages: ReturnType<typeof row>[][], run: () => Promise<T>): Promise<T> {
  const oldFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    expect(url.hostname).toBe("api.github.com");
    const page = Number(url.searchParams.get("page"));
    return Response.json(pages[page - 1] ?? []);
  }) as typeof fetch;
  try { return await run(); } finally { globalThis.fetch = oldFetch; }
}

test("Claude history retains and maps only newer rows; each boundary is compared once", async () => {
  const pages = [
    Array.from({ length: 30 }, (_, i) => row(59 - i)),
    Array.from({ length: 30 }, (_, i) => row(29 - i)),
  ];
  const originalPush = Array.prototype.push;
  const originalMatch = String.prototype.match;
  let retained = 0;
  let boundaryScans = 0;
  Array.prototype.push = function (...items: unknown[]) {
    for (const item of items) {
      if (item && typeof item === "object" && "tag_name" in item) retained++;
    }
    return originalPush.apply(this, items);
  };
  String.prototype.match = function (this: string, ...args: unknown[]) {
    if (String(this) === "2.0.27" && String(args[0]) === "/[0-9]+/g") boundaryScans++;
    return Reflect.apply(originalMatch, this, args);
  } as typeof String.prototype.match;
  try {
    const result = await mockPages(pages, () => fetchClaudeSince("2.0.27"));
    expect(result).toEqual(Array.from({ length: 32 }, (_, i) => {
      const n = i + 28, r = row(n);
      return {
        product: "claude", version: `2.0.${n}`, displayVersion: `2.0.${n}`,
        title: `Claude Code 2.0.${n}`, notes: r.body, url: r.html_url,
      };
    }));
  } finally {
    Array.prototype.push = originalPush;
    String.prototype.match = originalMatch;
  }
  console.log("retained stable rows, boundary scans:", retained, boundaryScans);
  expect([retained, boundaryScans]).toEqual([32, 60]);
});

test("unordered boundary pages, empty history and seeding preserve Claude semantics", async () => {
  const pages = [[row(9), row(5), row(8), row(7, true), row(4)]];
  await mockPages(pages, async () => {
    expect((await fetchClaudeSince("2.0.5")).map(r => r.version)).toEqual(["2.0.8", "2.0.9"]);
    expect(await fetchClaudeSince("2.0.10")).toEqual([]);
    expect((await fetchLatestClaude())?.version).toBe("2.0.9");
    await expect(fetchClaudeSince("2.0.0")).rejects.toThrow("incomplete release history");
  });
});

test("a Claude release repeated across pages cannot displace the next patch in a bundle", async () => {
  const first = { ...row(1), body: "- Added /resume support for switching between local projects" };
  const second = { ...row(2), body: "- Added /config support for changing the terminal theme" };
  const page = [...Array.from({ length: 28 }, (_, i) => row(30 - i, true)), second, first];
  const walk = (overlap: boolean) => mockPages(
    [page, overlap ? [first, row(0)] : [row(0)]], () => fetchClaudeSince("2.0.0"),
  );
  const control = await walk(false);
  const repeated = await walk(true);
  expect(selectRadarCandidate(control, "2.0.0").candidate?.coveredVersions).toEqual(["2.0.1", "2.0.2"]);
  expect(selectRadarCandidate(repeated, "2.0.0")).toEqual(selectRadarCandidate(control, "2.0.0"));
  expect(repeated).toEqual(control);
});
