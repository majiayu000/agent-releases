import { expect, test } from "bun:test";
import { estimateTokens } from "./plan.ts";

function reference(text: string): number {
  const ascii = text.replace(/[^\x00-\x7f]/g, "").length;
  return Math.ceil(ascii / 3.5) + (text.length - ascii);
}

test("estimateTokens preserves the historical UTF-16 approximate count", () => {
  const inputs = ["", "\u0000\u007f\u0080", "abcde\n", "é中😀", "\ud800\udfff", "\ud800", "\udfff"];
  for (let i = 0; i <= 0xffff; i++) {
    const text = "x" + String.fromCharCode(i) + "xyz";
    if (estimateTokens(text) !== reference(text)) throw new Error("mismatch at " + i);
  }
  let seed = 0x13371337;
  for (let i = 0; i < 1000; i++) {
    let text = "";
    for (let j = 0; j <= (i % 127); j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      text += String.fromCharCode(j % 2 === 0 ? seed % 128 : seed >>> 16);
    }
    inputs.push(text);
  }
  inputs.push("文😀\n".repeat(65536), "abc".repeat(65536));
  for (const text of inputs) expect(estimateTokens(text)).toBe(reference(text));
});
