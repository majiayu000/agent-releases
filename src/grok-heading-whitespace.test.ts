import { expect, test } from "bun:test";
import { parseVersionBlocks } from "./sources/grok-build.ts";

test("line wrapping and ordinary HTML spacing preserve version boundaries", () => {
  const html = '<h2><span>Grok</span>\n  <span>Build</span> 1.2.3</h2><li>New release</li>' +
    '<h2>Grok&nbsp;Build <code>1.2.2</code></h2><li>Previous release</li>';
  expect(parseVersionBlocks(html).map(r => [r.version, r.notes])).toEqual([
    ["1.2.3", "## Grok Build 1.2.3\n- New release"],
    ["1.2.2", "## Grok Build 1.2.2\n- Previous release"],
  ]);
});

test("two heading boundaries still exclude compatibility prose", () => {
  const html = '<h2>Grok  Build 1.2.3</h2><li>Compatible with Grok Build 1.0.0</li>' +
    '<h2>Grok Build 1.2.2</h2><li>Previous release</li>';
  expect(parseVersionBlocks(html).map(r => r.version)).toEqual(["1.2.3", "1.2.2"]);
});

test("plain release headings and note text stay unchanged", () => {
  expect(parseVersionBlocks('<h2>Grok Build 1.2.3</h2><li>New option</li>')[0]?.notes)
    .toBe("## Grok Build 1.2.3\n- New option");
});
