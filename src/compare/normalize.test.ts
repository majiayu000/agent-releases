import { expect, test } from "bun:test";
import { FIXTURES } from "./plan.ts";
import { normalize } from "./summarize.ts";

test("plain comparison fixtures need no replacement passes", () => {
  const texts = Object.values(FIXTURES);
  const original = String.prototype.replace;
  let passes = 0;
  String.prototype.replace = function (...args: unknown[]) {
    if (texts.includes(String(this))) passes++;
    return Reflect.apply(original, this, args);
  };
  let output;
  try { output = texts.map(normalize); }
  finally { String.prototype.replace = original; }
  expect(output).toEqual(texts);
  expect(passes).toBe(0);
});

test("each marker alone still triggers normalization, even after long plain text", () => {
  const prefix = FIXTURES["chinese-1600.txt"]!;
  for (const [input, output] of [
    ["cc_version=2.1.2", "cc_version=<version>"],
    ["tool-results/name_8.txt", "tool-results/<file>.txt"],
    ["d0e7a189-7901-46db-b656-55778c1b80a6", "<session>"],
    ["cc_version other-words", "cc_version other-words"],
  ]) expect(normalize(prefix + input)).toBe(prefix + output);
});
