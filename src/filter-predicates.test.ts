import { expect, test } from "bun:test";
import { hasHeadlineChange, hasUserFacingChange, isEmptyChore } from "./filter.ts";

function countedNotes(lines: string[]) {
  let visits = 0;
  const notes = { split: () => ({
    *[Symbol.iterator]() { for (const line of lines) { visits++; yield line; } },
  }) } as unknown as string;
  return { notes, visits: () => visits };
}

const source = ["## Fixes", "- Added missing lock", "## Features",
    "- chore: maintenance", "- Added new export mode in the terminal",
    "- New models available", ...Array.from({length: 2048}, (_, i) => `- Added feature ${i}`)];
for (const [predicate, result, visits] of [
    [isEmptyChore, false, 5], [hasUserFacingChange, true, 5], [hasHeadlineChange, true, 6],
  ] as const) {
  test(predicate.name + " stops at the first decisive eligible feature", () => {
    const counted = countedNotes(source);
    expect(predicate(counted.notes)).toBe(result);
    expect(counted.visits()).toBe(visits);
  });
}

test("release predicates scan to the end when no eligible feature exists", () => {
  const lines = ["## Features", "- chore: maintenance", "- Documentation updates",
    "## Fixes", "- Added missing model", "~~~md", "- New models available", "~~~"];
  for (const [predicate, result] of [
    [isEmptyChore, true], [hasUserFacingChange, false], [hasHeadlineChange, false],
  ] as const) {
    const counted = countedNotes(lines);
    expect(predicate(counted.notes)).toBe(result);
    expect(counted.visits()).toBe(lines.length);
    expect(predicate(lines.join("\n"))).toBe(result);
  }
});
