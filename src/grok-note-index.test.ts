import { expect, test } from "bun:test";
import { parseVersionBlocks } from "./sources/grok-build.ts";

test("inline formatting does not affect note-element ordering and pairing", () => {
  const items = Array.from({length: 128}, (_, index) =>
    `<li>Feature ${index}: ${'<span title="ordinary > label"><em><code>word</code></em></span>'.repeat(32)}</li>`);
  const html = '<h2>Grok Build 1.2.3</h2><h3>Features</h3><ul>' + items.join("") +
    '</ul><h3>Bug Fixes</h3><li>Fixed minor issue</li><h2>Grok Build 1.2.2</h2><li>Older</li>';
  const result = parseVersionBlocks(html);
  expect(result.map(r => [r.version, r.notes])).toEqual([
    ["1.2.3", ["## Grok Build 1.2.3", "### Features", ...items.map((_, i) =>
      `- Feature ${i}: ${"word".repeat(32)}`), "### Bug Fixes", "- Fixed minor issue"].join("\n")],
    ["1.2.2", "## Grok Build 1.2.2\n- Older"],
  ]);
});

test("first closing tag keeps existing nested and malformed note semantics", () => {
  const prefix = "<h2>Grok Build 1.2.3</h2>";
  expect(parseVersionBlocks(prefix + '<li><span>Outer</span><li>Inner</li><em>Tail</em></li><h3>Later</h3><li>Good</li>')[0]?.notes)
    .toBe("## Grok Build 1.2.3\n- Outer Inner\n### Later\n- Good");
  expect(parseVersionBlocks(prefix + '<h3>Unclosed <span>heading</span><li>Independent</li>')[0]?.notes)
    .toBe("## Grok Build 1.2.3\n- Independent");
});
