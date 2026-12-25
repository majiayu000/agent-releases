import { expect, test } from "bun:test";
import { parseVersionBlocks, fetchGrokBuildSince } from "./sources/grok-build.ts";

test("quoted HTML attribute text cannot introduce Grok release markers", async () => {
  const original = globalThis.fetch;
  try {
    for (const quote of ['"', "'"]) {
      const attr = (value: string) => ` title=${quote}${value}${quote}`;
      const newest = "<h2" + attr("an > arrow") + ">Grok Build 1.2.3</h2><li>Newest</li>";
      const fake = "<div" + attr("<h2>Grok Build 9.9.9</h2> Latest v8.8.8") + "></div>";
      const fakeMarkdown = "<div" + attr("\n## Grok Build 7.7.7\n") + "></div>";
      const previous = "<h2>Grok Build 1.2.2</h2><li>Older</li>";
      for (const html of [newest + fake + fakeMarkdown + previous, newest + fake + fakeMarkdown]) {
        const expected = html.endsWith(previous) ? ["1.2.3", "1.2.2"] : ["1.2.3"];
        expect(parseVersionBlocks(html).map(r => r.version)).toEqual(expected);
        globalThis.fetch = (async () => new Response(html)) as unknown as typeof fetch;
        expect((await fetchGrokBuildSince(null))[0]?.version).toBe("1.2.3");
        expect(parseVersionBlocks(html)[0]?.notes).toBe("## Grok Build 1.2.3\n- Newest");
      }
    }
  } finally {
    globalThis.fetch = original;
  }
});

test("marker scan preserves plain labels and actual mixed headings", () => {
  const html = '<p title="metadata > label">Grok Build 1.2.3</p><li>New</li>\n## Grok Build 1.2.2\n- Old';
  expect(parseVersionBlocks(html).map(r => [r.version, r.notes])).toEqual([
    ["1.2.3", "- New"], ["1.2.2", "- Old"],
  ]);
});
