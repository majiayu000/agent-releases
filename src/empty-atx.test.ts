import { expect, test } from "bun:test";
import { isNotable, pickBullets } from "./filter.ts";
import { parseVersionBlocks } from "./sources/grok-build.ts";

test("empty ATX headings reopen sibling sections but not descendants", () => {
  for (const boundary of ["##", " ## ", "  ##\t", "   ##"]) {
    const notes = ["## Bug Fixes", "- Missing lock is now available", "###", "- Another fix detail", boundary, "- Added export mode"].join("\r\n");
    expect(pickBullets(notes)).toEqual(["Added export mode"]);
    expect(isNotable(notes)).toBe(true);
  }
  for (const boundary of ["##suffix", "#######", "    ##", "###"]) {
    expect(pickBullets(["## Bug Fixes", boundary, "- Fix detail without prefix"].join("\n"))).toEqual([]);
  }
});

test("Grok Markdown fallback preserves empty release-note headings", () => {
  const source = ["## Grok Build 1.2.0", "### Bug Fixes", "- Missing lock is now available", "####", "- Another fix detail", "###", "- Added export mode", "## Grok Build 1.1.0", "- Older note"].join("\r\n");
  const releases = parseVersionBlocks(source);
  expect(releases).toHaveLength(2);
  expect(pickBullets(releases[0]!.notes)).toEqual(["Added export mode"]);
  expect(pickBullets(releases[1]!.notes)).toEqual(["Older note"]);
});
