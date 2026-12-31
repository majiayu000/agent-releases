import { expect, test } from "bun:test";
import { stripMarkdownForX } from "./x-markdown.ts";

test("sparse bold headings do not split the whole draft into lines", () => {
  const body = "release **inline**\r\n".repeat(2048);
  const draft = body + "\t**更新** today\n" + body + "**Next**\n";
  const original = String.prototype.split;
  let entries = 0;
  String.prototype.split = function (separator: string | RegExp | { [Symbol.split](s: string, limit?: number): string[] }, limit?: number) {
    const result = Reflect.apply(original, this, [separator, limit]);
    if (String(this) === draft && separator === "\n") entries += result.length;
    return result;
  };
  try {
    expect(stripMarkdownForX(draft)).toEqual({
      text: body + "\t更新 today\n" + body + "Next\n",
      warnings: ["removed line-leading ** bold on 2 line(s); X does not render Markdown"],
    });
  } finally {
    String.prototype.split = original;
  }
  console.log("sparse bold split entries", entries);
  expect(entries).toBe(0);
});

test("consume only the first closing pair on each LF-delimited line", () => {
  expect(stripMarkdownForX("**A** **B**\r\n**\n  **open\n\nx\r**not a new line**\n**last**")).toEqual({
    text: "A **B**\r\n\n  open\n\nx\r**not a new line**\nlast",
    warnings: ["removed line-leading ** bold on 4 line(s); X does not render Markdown"],
  });
  expect(stripMarkdownForX("alpha **literal**\n\n")).toEqual({ text: "alpha **literal**\n\n", warnings: [] });
});
