import { expect, test } from "bun:test";
import { pickBullets, isEmptyChore, sectionLines } from "./filter.ts";

test("bullet classification skips width-sized masks for fenced examples", () => {
  const line = "漢abc😀".repeat(8192);
  const notes = ["Bug fixes", "~~~md", line, "~~~", "---",
    "- Added export mode", "## Bug fixes", "- Fix crash",
    "## Features", "- Added picker"].join("\n");
  const repeat = String.prototype.repeat;
  let maskedBytes = 0;
  String.prototype.repeat = function (count: number): string {
    if (String(this) === " ") maskedBytes += count;
    return repeat.call(this, count);
  };
  try {
    expect(pickBullets(notes)).toEqual(["Added export mode", "Added picker"]);
    expect(isEmptyChore(notes)).toBe(false);
  } finally {
    String.prototype.repeat = repeat;
  }
  console.log("fenced mask UTF16 units:", maskedBytes);
  expect(maskedBytes).toBe(0);
});

test("public section lines retain masked width and fenced block breaks Setext title", () => {
  const notes = ["Bug fixes", "```ts\r", "a\rb漢😀", "```", "---", "- Added export mode"].join("\n");
  const lines = [...sectionLines(notes)];
  expect(lines[1]!.raw).toBe("     \r");
  expect(lines[2]!.raw).toBe(" \r    ");
  expect(lines[4]!.heading).toBeNull();
  expect(pickBullets(notes)).toEqual(["Added export mode"]);
});
