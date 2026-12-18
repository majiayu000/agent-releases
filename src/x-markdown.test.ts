import { describe, expect, test } from "bun:test";
import { stripMarkdownForX } from "./x-markdown.ts";
import { stripMarkdownForX as fromPostOnce } from "./post-once.ts";

describe("shared stripMarkdownForX", () => {
  test("post-once re-exports the shared implementation", () => {
    expect(fromPostOnce).toBe(stripMarkdownForX);
  });

  test("radar-style draft loses every backtick but keeps identifiers", () => {
    const { text, warnings } = stripMarkdownForX("🟣🚀 【Claude】Claude Code 2.1.294 发布\n\n🔧 修复 `PreToolUse` hooks 在 `--print` 下不触发");
    expect(text).toBe("🟣🚀 【Claude】Claude Code 2.1.294 发布\n\n🔧 修复 PreToolUse hooks 在 --print 下不触发");
    expect(warnings).toEqual(["removed 4 backtick(s); X does not render Markdown"]);
  });
});

test("cleans line-leading bold in both LF and CRLF drafts without changing line endings", () => {
  const draft = "  **第一段** 结尾\r\n普通 **保留**\r\n\t**第二段**\n**第三段**\r\n";
  const cleaned = "  第一段 结尾\r\n普通 **保留**\r\n\t第二段\n第三段\r\n";
  expect(stripMarkdownForX(draft)).toEqual({
    text: cleaned,
    warnings: ["removed line-leading ** bold on 3 line(s); X does not render Markdown"],
  });
  expect(stripMarkdownForX(cleaned)).toEqual({ text: cleaned, warnings: [] });
});

test("counts repeated backticks without materializing the match array", () => {
  const draft = "`word` ".repeat(2048);
  const original = String.prototype.match;
  let globalBacktickMatches = 0;
  String.prototype.match = function (pattern) {
    if (String(this) === draft && String(pattern) === "/`/g") globalBacktickMatches++;
    return Reflect.apply(original, this, [pattern]);
  };
  try {
    expect(stripMarkdownForX(draft)).toEqual({
      text: "word ".repeat(2048),
      warnings: ["removed 4096 backtick(s); X does not render Markdown"],
    });
    expect(stripMarkdownForX("普通行")).toEqual({ text: "普通行", warnings: [] });
  } finally {
    String.prototype.match = original;
  }
  expect(globalBacktickMatches).toBe(0);
});
