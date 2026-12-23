import { expect, test } from "bun:test";
import { parseVersionBlocks } from "./sources/grok-build.ts";
import { pickBullets } from "./filter.ts";

test("Markdown fallback keeps section boundaries in release notes", () => {
  const notes = parseVersionBlocks([
    "## Grok Build 1.2.0",
    "### Bug Fixes",
    "- Selection survives reopening the panel",
    "#### Rendering",
    "- Cursor stays on the active row",
    "### Features",
    "- Added a new model",
    "### Documentation",
    "- Updated examples",
    "## Grok Build 1.1.0",
    "- Older release",
  ].join("\n"))[0]!.notes;
  expect(pickBullets(notes)).toEqual(["Added a new model"]);
  expect(notes).toContain("### Bug Fixes\n- Selection survives reopening the panel");
});

test("Markdown sections keep CRLF, indented headings and plain-note compatibility", () => {
  const notes = parseVersionBlocks([
    "## Grok Build 1.2.0",
    "  ### Bug Fixes",
    "- Selection survives reopening",
    "  ### Features",
    "* New option",
  ].join("\r\n"))[0]!.notes;
  expect(pickBullets(notes)).toEqual(["New option"]);
  expect(parseVersionBlocks("## Grok Build 1.2.0\n- Plain note")[0]!.notes).toBe("- Plain note");
});

test("Fenced examples do not create subsection headings or release bullets", () => {
  const notes = parseVersionBlocks([
    "## Grok Build 1.2.0",
    "### Features",
    "```markdown",
    "### Bug Fixes",
    "- Example only",
    "```",
    "- Added a new model",
  ].join("\r\n"))[0]!.notes;
  expect(pickBullets(notes)).toEqual(["Added a new model"]);
  expect(notes).not.toContain("Example only");
});

test("Markdown fallback retains top-level ordered and indented list markers", () => {
  const notes = parseVersionBlocks([
    "## Grok Build 1.2.0",
    "### Bug Fixes",
    "  1. Cursor no longer jumps",
    "### Features",
    "  - Added a new model",
    "2. Added a new command",
    "  * Added a new panel",
    "   3) Added a new option",
    "- Added an explicit plain note",
    "-\u00a0Legacy nonbreaking space",
    "    - Indented example",
    "~~~markdown",
    "  4. Fenced example",
    "~~~",
  ].join("\n"))[0]!.notes;
  expect(pickBullets(notes, 10)).toEqual([
    "Added a new model", "Added a new command",
    "Added a new panel", "Added a new option", "Added an explicit plain note",
    "Legacy nonbreaking space",
  ]);
  expect(notes).toContain("### Bug Fixes\n- Cursor no longer jumps");
  expect(notes).not.toContain("Indented example");
  expect(notes).not.toContain("Fenced example");
});
