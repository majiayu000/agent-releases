import { expect, test } from "bun:test";
import { pickBullets, isNotable } from "./filter.ts";

test("bounded feature picking stops reading lines once its output is full", () => {
  const source = ["## Fixes", "- Fixed timeout", "## Features", "- Add export mode", "- Add history pane", ...Array.from({ length: 64 }, (_, i) => `- Add feature ${i}`)];
  const notes = source.join("\n");
  let visits = 0;
  const indexOf = String.prototype.indexOf;
  String.prototype.indexOf = function (needle, position) {
    if (String(this) === notes && needle === "\n") visits++;
    return indexOf.call(this, needle, position);
  };
  let result: string[];
  try { result = pickBullets(notes, 2); }
  finally { String.prototype.indexOf = indexOf; }
  expect(result).toEqual(["Add export mode", "Add history pane"]);
  expect(visits).toBe(5);
});

test("unbounded and negative limits still consider all features", () => {
  const notes = "- Add export mode\n- Add history pane";
  expect(pickBullets(notes, Infinity)).toEqual(["Add export mode", "Add history pane"]);
  expect(pickBullets(notes, -1)).toEqual(["Add export mode"]);
});

test("excludes fenced examples from release bullets and heading state", () => {
  const notes = ["## Fixes", "- Fixed timeout", "~~~~md", "## Features", "- Add example mode", "~~~", "- Add still fake", "~~~~", "- Add hidden fix detail", "## Features", " ```md", "- Add fake pane", "```", "- Add export mode"].join("\n");
  expect(pickBullets(notes)).toEqual(["Add export mode"]);
  expect(pickBullets("## Features\n````md\n- fake\n```\n- fake too\n````\n- Add real mode")).toEqual(["Add real mode"]);
});

test("a fence-only list is not structured release notes", () => {
  expect(() => isNotable("~~~md\n- fake feature\n~~~")).toThrow("No structured release changes");
  expect(isNotable("~~~md\n- fake feature\n~~~\n- Fixed timeout")).toBe(false);
});

test("CRLF fences keep sample bullets out of release changes", () => {
  const notes = ["## Fixes", "- Fixed timeout", "```md", "## Features", "- Add fake pane", "```", "- Add hidden fix detail", "## Features", "- Add real mode"].join("\r\n");
  expect(pickBullets(notes)).toEqual(["Add real mode"]);
  expect(() => isNotable(["~~~md", "- fake feature", "~~~"].join("\r\n"))).toThrow("No structured release changes");
  expect(pickBullets(["## Features", "- Add export mode", "- Add history pane"].join("\r\n"))).toEqual(["Add export mode", "Add history pane"]);
});

test("indented ATX headings preserve excluded subsections and reopen features", () => {
  const notes = ["  ## Bug Fixes", "- Startup history pane resets unexpectedly", "   ### Windows", "- Terminal hangs when reopening", " ## Features", "- Added export mode"].join("\n");
  expect(pickBullets(notes)).toEqual(["Added export mode"]);
});

test("indented excluded headings alone do not qualify as notable", () => {
  for (const indent of [" ", "  ", "   "]) {
    expect(isNotable(indent + "## Fixes\n- Improved startup reliability in export mode")).toBe(false);
  }
  expect(pickBullets("## Features\n    ## Fixes\n- Added export mode")).toEqual(["Added export mode"]);
});

test("standard plus-marked and parenthesized ordered release lists remain structured", () => {
  for (const marker of ["+", "1)", "12)"]) {
    const notes = marker + " Added export mode";
    expect(isNotable(notes)).toBe(true);
    expect(pickBullets(notes)).toEqual(["Added export mode"]);
    expect(isNotable(marker + " Fixed export timeout")).toBe(false);
  }
});

test("additional list markers preserve section and fence exclusions", () => {
  const notes = ["## Fixes", "+ Added missing null check", "### Windows", "1) Added missing lock", "## Features", "~~~md", "+ Added fake pane", "2) Added fake menu", "~~~", "  + Added export mode", "  2) Added history pane", "- Existing feature"].join("\n");
  expect(pickBullets(notes, 2)).toEqual(["Added export mode", "Added history pane"]);
  expect(pickBullets(notes, Infinity)).toEqual(["Added export mode", "Added history pane", "Existing feature"]);
});

test("Setext release sections suppress bug-fix bullets and reopen feature sections", () => {
  const notes = ["Bug Fixes", "---------", "- Added missing shutdown command", "Features", "--------", "- Added export mode"].join("\n");
  expect(pickBullets(notes)).toEqual(["Added export mode"]);
  expect(isNotable("Bug Fixes\n=========\n- Added missing shutdown command")).toBe(false);
});

test("Setext underlines respect blank lines, fenced examples and existing hierarchy", () => {
  const notes = ["## Fixes", "- Added missing lock", "### Windows", "- Added missing timeout", " Features ", " -----", "- Added export mode", "Documentation", "", "-----", "- Added history pane", "Bug Fixes", "~~~md", "-----", "~~~", "-----", "- Added real pane"].join("\r\n");
  expect(pickBullets(notes, Infinity)).toEqual(["Added export mode", "Added history pane", "Added real pane"]);
});
