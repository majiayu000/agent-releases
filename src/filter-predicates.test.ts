import { expect, test } from "bun:test";
import { hasHeadlineChange, hasUserFacingChange, isEmptyChore } from "./filter.ts";

function countVisits(lines: string[], predicate: (notes: string) => boolean) {
  const notes = lines.join("\n");
  let visits = 0;
  const indexOf = String.prototype.indexOf;
  String.prototype.indexOf = function (needle, position) {
    if (String(this) === notes && needle === "\n") visits++;
    return indexOf.call(this, needle, position);
  };
  try { return { result: predicate(notes), visits }; }
  finally { String.prototype.indexOf = indexOf; }
}

const source = ["## Fixes", "- Added missing lock", "## Features",
    "- chore: maintenance", "- Added new export mode in the terminal",
    "- New models available", ...Array.from({length: 2048}, (_, i) => `- Added feature ${i}`)];
for (const [predicate, result, visits] of [
    [isEmptyChore, false, 5], [hasUserFacingChange, true, 5], [hasHeadlineChange, true, 6],
  ] as const) {
  test(predicate.name + " stops at the first decisive eligible feature", () => {
    expect(countVisits(source, predicate)).toEqual({ result, visits });
  });
}

test("release predicates scan to the end when no eligible feature exists", () => {
  const lines = ["## Features", "- chore: maintenance", "- Documentation updates",
    "## Fixes", "- Added missing model", "~~~md", "- New models available", "~~~"];
  for (const [predicate, result] of [
    [isEmptyChore, true], [hasUserFacingChange, false], [hasHeadlineChange, false],
  ] as const) {
    expect(countVisits(lines, predicate)).toEqual({ result, visits: lines.length });
    expect(predicate(lines.join("\n"))).toBe(result);
  }
});
