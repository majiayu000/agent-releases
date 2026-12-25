import { expect, test } from "bun:test";
import { parseVersionBlocks } from "./sources/grok-build.ts";

const heading = "<h2>Grok Build 1.2.3</h2>";
const previous = "<h2>Grok Build 1.2.2</h2><li>Older</li>";

test("Grok note boundaries ignore quoted markup in opening and nested tags", () => {
  for (const quote of ['"', "'"]) {
    const attr = (value: string) => ` title=${quote}${value}${quote}`;
    expect(parseVersionBlocks(heading + `<h3${attr('a > b')}>Features</h3><ul><li${attr('x > y')}>Added <span${attr('</li>')}>feature</span>.</li></ul>` + previous).map(r => r.notes)).toEqual([
      "## Grok Build 1.2.3\n### Features\n- Added feature.", "## Grok Build 1.2.2\n- Older",
    ]);
    expect(parseVersionBlocks(heading + `<div${attr('<h3>Bug Fixes</h3><li>Fake</li>')}></div><h3>Features</h3><li>Actual</li>` + previous).map(r => r.notes)).toEqual([
      "## Grok Build 1.2.3\n### Features\n- Actual", "## Grok Build 1.2.2\n- Older",
    ]);
  }
});
