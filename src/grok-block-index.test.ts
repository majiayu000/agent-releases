import { expect, test } from "bun:test";
import { parseVersionBlocks } from "./sources/grok-build.ts";

test("keeps note boundaries and document order across mixed Grok version markers", () => {
  expect(parseVersionBlocks([
    "<h2>Grok Build 1.2.0</h2><ul><li>Newest</li></ul>",
    "## Grok Build 1.1.0\n- Middle",
  ].join("\n")).map(({ version, notes }) => [version, notes])).toEqual([
    ["1.2.0", "## Grok Build 1.2.0\n- Newest"],
    ["1.1.0", "- Middle"],
  ]);
  expect(parseVersionBlocks([
    "<p>Grok Build 1.2.0</p><ul><li>Newest</li></ul>",
    "## Grok Build 1.1.0\n- Middle",
    "<p>Grok Build 1.0.8</p><ul><li>Older</li></ul>",
    "<p>Latest v1.0.7</p><ul><li>Oldest</li></ul>",
  ].join("\n")).map(({ version, notes }) => [version, notes])).toEqual([
    ["1.2.0", "- Newest"],
    ["1.1.0", "- Middle"],
    ["1.0.8", "- Older"],
    ["1.0.7", "- Oldest"],
  ]);
});

test("keeps HTML release headings after reaching the Markdown heading threshold", () => {
  expect(parseVersionBlocks([
    "## Grok Build 1.2.0\n- Newest mentions Grok Build 9.0.0 in prose",
    "<h2>Grok Build 1.1.0</h2><ul><li>Middle</li></ul>",
    "## Grok Build 1.0.0\n- Oldest",
  ].join("\n")).map(({ version, notes }) => [version, notes])).toEqual([
    ["1.2.0", "- Newest mentions Grok Build 9.0.0 in prose"],
    ["1.1.0", "## Grok Build 1.1.0\n- Middle"],
    ["1.0.0", "- Oldest"],
  ]);
});

test("inline hashes in a release note do not start a release", () => {
  const parsed = parseVersionBlocks([
    "## Grok Build 1.2.0",
    "- Example: write \`## Grok Build 9.9.9\` in a document.",
    "  ### Grok Build 1.1.0",
    "- Previous release.",
  ].join("\n"));
  expect(parsed.map(({ version, notes }) => [version, notes])).toEqual([
    ["1.2.0", "- Example: write \`## Grok Build 9.9.9\` in a document."],
    ["1.1.0", "- Previous release."],
  ]);
});

test("generic fallback ignores inline Markdown markers but still finds plain release labels", () => {
  const parsed = parseVersionBlocks([
    "## Grok Build 1.2.0",
    "- Example: write \`## Grok Build 9.9.9\` in a document.",
    "Grok Build 1.1.0",
    "- Previous release.",
  ].join("\n"));
  expect(parsed.map(({ version, notes }) => [version, notes])).toEqual([
    ["1.2.0", "- Example: write \`## Grok Build 9.9.9\` in a document."],
    ["1.1.0", "- Previous release."],
  ]);
});
