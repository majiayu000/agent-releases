import { expect, test } from "bun:test";
import { pickBullets } from "./filter.ts";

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
