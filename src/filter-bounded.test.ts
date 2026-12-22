import { expect, test } from "bun:test";
import { pickBullets, isNotable } from "./filter.ts";

test("bounded feature picking stops reading lines once its output is full", () => {
  const source = ["## Fixes", "- Fixed timeout", "## Features", "- Add export mode", "- Add history pane", ...Array.from({ length: 64 }, (_, i) => `- Add feature ${i}`)];
  let visits = 0;
  const notes = { split: () => ({
    *[Symbol.iterator]() { for (const line of source) { visits++; yield line; } },
  }) } as unknown as string;
  expect(pickBullets(notes, 2)).toEqual(["Add export mode", "Add history pane"]);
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
