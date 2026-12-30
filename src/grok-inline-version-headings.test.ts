import { expect, test } from "bun:test";
import { parseVersionBlocks } from "./sources/grok-build.ts";

test("formatting inside real version headings retains both release boundaries", () => {
  const html = '<h2><span>Grok Build</span> <code>1.2.3</code></h2><li>New replay command</li>' +
    '<h2>Grok <em>Build</em> <span>v1.2.2</span></h2><li>Older option</li>';
  expect(parseVersionBlocks(html).map(r => [r.version, r.notes])).toEqual([
    ["1.2.3", "## Grok Build 1.2.3\n- New replay command"],
    ["1.2.2", "## Grok Build v1.2.2\n- Older option"]
  ]);
});

test("plain and formatted headings prevent ordinary prose labels from creating release blocks", () => {
  const html = '<h2>Grok Build 1.2.3</h2><li>Compatibility with Grok Build 1.1.0</li>' +
    '<h2><strong>Grok Build</strong> <span>1.2.2</span></h2><li>Previous option</li>';
  expect(parseVersionBlocks(html).map(r => r.version)).toEqual(["1.2.3", "1.2.2"]);
});

test("ordinary nonversion headings and legacy plain headings remain unchanged", () => {
  expect(parseVersionBlocks('<h2>Grok Build 1.2.3</h2><h3><em>Features</em></h3><li>New command</li>')[0]?.notes)
    .toBe("## Grok Build 1.2.3\n### Features\n- New command");
  expect(parseVersionBlocks("## Grok Build 1.2.3\n- New command")[0]?.notes).toBe("- New command");
});
