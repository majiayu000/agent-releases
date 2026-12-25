import { expect, test } from "bun:test";
import { pickBullets } from "./filter.ts";
import { parseVersionBlocks } from "./sources/grok-build.ts";

test("Grok Markdown preserves Setext exclusions and reopened sections", () => {
  for (const underline of ["---------", "========="]) {
    const excluded = "Bug Fixes\n" + underline + "\n- Add experimental switch to legacy parser";
    expect(pickBullets(parseVersionBlocks("## Grok Build 1.2.3\n" + excluded)[0]!.notes)).toEqual([]);
    const reopened = "## Bug Fixes\n- Fix legacy startup\n\nFeatures\n" + underline + "\n- Add a new command for replay";
    expect(pickBullets(parseVersionBlocks("## Grok Build 1.2.3\n" + reopened)[0]!.notes)).toEqual(["Add a new command for replay"]);
  }
});
test("Grok Markdown keeps multiline and nested headings and ignores rules and fences", () => {
  const cases = [
    ["Bug\nFixes\n---\n- Add legacy switch", []],
    ["# Bug Fixes\nFeatures\n---\n- Add legacy switch", []],
    ["## Bug Fixes\n\n---\n- Add legacy switch", []],
    ["## Bug Fixes\nFeatures\n\n---\n- Add legacy switch", []],
    ["## Bug Fixes\nFeatures\n```md\nexample\n```\n---\n- Add legacy switch", []],
    ["## Bug Fixes\nFeatures\n---\n- Add replay command", ["Add replay command"]],
    ["## Bug Fixes\n\n```md\nFeatures\n---\n```\n- Add legacy switch", []],
    ["## Bug Fixes\r\n  Features\r\n  ===\r\n- Add replay command", ["Add replay command"]],
    ["## Bug Fixes\n## Features\n- Add replay command", ["Add replay command"]],
  ] as const;
  for (const [body, expected] of cases) {
    expect(pickBullets(body)).toEqual([...expected]);
    expect(pickBullets(parseVersionBlocks("## Grok Build 1.2.3\n" + body)[0]!.notes)).toEqual([...expected]);
  }
  expect(parseVersionBlocks("<h2>Grok Build 1.2.3</h2><h2>Features</h2><ul><li>Add replay command</li></ul>")[0]!.notes).toBe("## Grok Build 1.2.3\n## Features\n- Add replay command");
});
