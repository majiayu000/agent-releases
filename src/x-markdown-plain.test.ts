import { expect, test } from "bun:test";
import { stripMarkdownForX } from "./x-markdown.ts";

test("clean plain multiline drafts without allocating a line array", () => {
  const plain = "ordinary release note\r\n".repeat(4096);
  const original = String.prototype.split;
  let splitLines = 0;
  String.prototype.split = function (separator: string | RegExp | { [Symbol.split](s: string, limit?: number): string[] }, limit?: number) {
    const result = Reflect.apply(original, this, [separator, limit]);
    if (String(this) === plain && separator === "\n") splitLines += result.length;
    return result;
  };
  try {
    expect(stripMarkdownForX(plain)).toEqual({ text: plain, warnings: [] });
    expect(stripMarkdownForX("ordinary `note`\nnext\r\n")).toEqual({
      text: "ordinary note\nnext\r\n",
      warnings: ["removed 2 backtick(s); X does not render Markdown"],
    });
  } finally {
    String.prototype.split = original;
  }
  console.log("plain split line entries", splitLines);
  expect(splitLines).toBe(0);
});

test("bold detection runs after removing backticks, retaining literal stars and line endings", () => {
  expect(stripMarkdownForX(" `*`* heading**\r\nplain *\ntext **stay**\n")).toEqual({
    text: "  heading\r\nplain *\ntext **stay**\n",
    warnings: [
      "removed 2 backtick(s); X does not render Markdown",
      "removed line-leading ** bold on 1 line(s); X does not render Markdown",
    ],
  });
  expect(stripMarkdownForX("")).toEqual({ text: "", warnings: [] });
});
