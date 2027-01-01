import { describe, expect, test } from "bun:test";
import { allowedTools, estimateTokens, FIXTURES, SUITES } from "./plan.ts";
import { fieldPaths, normalize, summarizeRequests } from "./summarize.ts";

const tools = [{ name: "Bash", description: "x" }];
const start = [{ role: "user", content: [{ type: "text", text: "hello" }] }];
const request = (messages: unknown[]) => ({ isMain: true, beta: "a,b", body: { model: "m", system: [{ type: "text", text: "sys" }], tools, messages } });
const result = (text: string) => ({ role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_a", content: text }] });

describe("summarizeRequests", () => {
  test("counts prompt, tools and results without keeping their text", () => {
    const summary = summarizeRequests([request(start), { countTokens: 7 }, request([...start, { role: "assistant", content: [] }, result("abc")])]);
    expect(summary.systemChars).toBe(3);
    expect(summary.firstMessagesChars).toBe(5);
    expect(summary.toolChars).toEqual({ Bash: JSON.stringify(tools[0]).length });
    expect(summary.results["toolu_a"]!.chars).toBe(3);
    expect(summary.tokenChecks).toEqual([7]);
    expect(JSON.stringify(summary)).not.toContain("hello");
  });

  test("summarizes long request lists without intermediate main or token arrays", () => {
    const requests = Array.from({ length: 10000 }, (_, i) =>
      i % 4 === 0 ? { countTokens: i } : request(start));
    const first = request(start);
    const last = request([...start, result("last result")]);
    requests.unshift(first);
    requests.push(last);
    let filters = 0, flatMaps = 0;
    const oldFilter = Array.prototype.filter;
    const oldFlatMap = Array.prototype.flatMap;
    Array.prototype.filter = function (...args: unknown[]) {
      if (this === requests) filters++;
      return Reflect.apply(oldFilter, this, args);
    };
    Array.prototype.flatMap = function (...args: unknown[]) {
      if (this === requests) flatMaps++;
      return Reflect.apply(oldFlatMap, this, args);
    };
    let summary;
    try { summary = summarizeRequests(requests); }
    finally {
      Array.prototype.filter = oldFilter;
      Array.prototype.flatMap = oldFlatMap;
    }
    expect(summary.results["toolu_a"]!.chars).toBe(11);
    expect(summary.firstMessagesChars).toBe(5);
    expect(summary.tokenChecks).toEqual(Array.from({ length: 2500 }, (_, i) => 4 * i));
    expect([filters, flatMaps]).toEqual([0, 0]);
  });

  test("a different result gives a different hash", () => {
    const hashOf = (text: string) => summarizeRequests([request([...start, result(text)])]).results["toolu_a"]!.hash;
    expect(hashOf("abc")).toBe(hashOf("abc"));
    expect(hashOf("abc")).not.toBe(hashOf("abd"));
  });

  test("text added after a call counts as a notice, the opening text does not", () => {
    const notice = { role: "system", content: [{ type: "text", text: "be brief" }] };
    const { notices } = summarizeRequests([request(start), request([...start, result("abc"), notice])]);
    expect(notices.map(({ afterCall, chars }) => ({ afterCall, chars }))).toEqual([{ afterCall: 1, chars: 8 }]);
  });

  test("a client that sent nothing is an error, not an empty result", () => {
    expect(() => summarizeRequests([{ countTokens: 1 }])).toThrow("no main request");
  });
});

test("normalize removes only what changes between two runs", () => {
  const path = (id: string, file: string) => `saved to /p/${id}/tool-results/${file}.txt cc_version=2.1.1.abc; keep 42`;
  expect(normalize(path("d0e7a189-7901-46db-b656-55778c1b80a6", "bkj8"))).toBe(normalize(path("f7439f00-f1dc-4f95-9640-8174b717a76c", "ba78")));
  expect(normalize("keep 42")).not.toBe(normalize("keep 43"));
});

test("fieldPaths lists nested keys and skips tool schemas", () => {
  expect([...fieldPaths({ a: [{ b: 1 }], tools: [{ hidden: 1 }] })].sort()).toEqual(["a", "a[].b", "tools"]);
});

describe("plan", () => {
  test("allows only the exact planned commands", () => {
    expect(allowedTools(SUITES["slow"]!)).toEqual(["Bash(sleep 100; echo slow-done)", "Bash(seq 1 5)"]);
  });

  test("every file that is read exists as a fixture", () => {
    const names = Object.values(SUITES).flat().filter((c) => c.tool === "Read").map((c) => String(c.input["file_path"]).split("/").pop()!);
    expect(names.filter((n) => !(n in FIXTURES))).toEqual([]);
  });

  test("Chinese text counts as more tokens than ASCII of the same length", () => {
    expect(estimateTokens("中文笔记")).toBe(4);
    expect(estimateTokens("note")).toBe(2);
  });
});

test("a duplicate tool result cannot hide a failure in the final request", () => {
  const failure = { role: "user", content: [
    { type: "tool_result", tool_use_id: "toolu_a", content: "failed", is_error: true },
  ] };
  expect(() => summarizeRequests([request(start), request([...start, failure, result("ok")])]))
    .toThrow("duplicate tool_use_id");
});

test("each tool result needs a nonblank string id", () => {
  for (const id of [undefined, null, false, 1, [], {}, "", " \t"]) {
    const block = { type: "tool_result", tool_use_id: id, content: "ok" };
    expect(() => summarizeRequests([request([...start, { role: "user", content: [block] }])]))
      .toThrow("invalid tool_use_id");
  }
});

test("earlier requests can repeat tool history, and distinct ids keep identical outputs", () => {
  const second = { role: "user", content: [
    { type: "tool_result", tool_use_id: "toolu_b", content: "ok" },
  ] };
  const history = [...start, result("ok")];
  const { results } = summarizeRequests([request(history), request([...history, second])]);
  expect(Object.keys(results)).toEqual(["toolu_a", "toolu_b"]);
  expect(results.toolu_a).toEqual(results.toolu_b);
});
