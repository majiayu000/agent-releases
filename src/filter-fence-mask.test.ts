import { expect, test } from "bun:test";
import { pickBullets, proseLines } from "./filter.ts";

test("masked fence lines retain every CR and UTF-16 position", () => {
  const lines = ["intro", "~~~md\r", "\r", "", "a\rb\r\rc", "漢😀\r\u2028\u2029\t", "~~~\r", "- Added export mode", ""];
  const notes = lines.join("\n");
  const expected = lines.map((line, i) => i >= 1 && i <= 6 ? line.replace(/[^\r]/g, " ") : line);
  expect([...proseLines(notes, true)]).toEqual(expected);
  expect([...proseLines(notes)]).toEqual([lines[0], lines[7], lines[8]]);
  expect(pickBullets(notes)).toEqual(["Added export mode"]);
});

test("large fenced example masks contiguous spans rather than individual UTF-16 units", () => {
  const line = "漢abc😀".repeat(4096) + "\r";
  const notes = ["~~~md", line, "~~~", "- Added export mode"].join("\n");
  const replace = String.prototype.replace;
  let operations = 0;
  String.prototype.replace = function (pattern: any, replacement: any): string {
    if (String(this) === line && pattern instanceof RegExp) {
      operations += [...line.matchAll(pattern)].length;
    }
    return replace.call(this, pattern, replacement);
  };
  let masked: string[] = [];
  try { masked = [...proseLines(notes, true)]; }
  finally { String.prototype.replace = replace; }
  expect(masked[1]).toBe(" ".repeat(line.length - 1) + "\r");
  expect(operations).toBe(1);
});
