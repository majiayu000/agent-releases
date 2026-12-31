import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { summarizeRequests, summarizeRun } from "./summarize.ts";

const first = { isMain: true, body: { system: "中文", tools: [], messages: [{ role: "user", content: "hello" }] } };
const last = { isMain: true, body: { messages: [...first.body.messages, { role: "user", content: "note" }] } };
const rows = [first, { countTokens: 0 }, { isMain: true }, { countTokens: 8 }, last];

test("request summaries consume a single-pass record source", () => {
  const expected = summarizeRequests(rows);
  const source = { [Symbol.iterator]: () => rows.values() };
  expect(summarizeRequests(source)).toEqual(expected);
});

test("run summaries preserve JSONL order, blank lines, optional logs and final records", () => {
  const dir = mkdtempSync(join(tmpdir(), "compare-jsonl-"));
  try {
    writeFileSync(join(dir, "exit-code.txt"), "0\n");
    const input = rows.map(row => JSON.stringify(row)).join("\r\n \t\r\n");
    writeFileSync(join(dir, "requests.jsonl"), input);
    const summary = summarizeRun(dir);
    expect(summary).toEqual({ exitCode: 0, ...summarizeRequests(rows), hooks: [], logFields: {} });
    expect(summary.tokenChecks).toEqual([0, 8]);
    expect(summary.notices).toHaveLength(1);

    writeFileSync(join(dir, "hooks.jsonl"), '{"hook_event_name":"Start"}\n\n{"hook_event_name":"Stop"}\n');
    writeFileSync(join(dir, "session.jsonl"), '{"type":"entry","a":1}\n{"type":"entry","b":2}');
    const withLogs = summarizeRun(dir);
    expect(withLogs.hooks).toEqual(["Start", "Stop"]);
    expect(withLogs.logFields.entry!.fields).toBe(3);

    // The first byte of the emoji falls at the end of a 64 KiB read.
    const prefix = '{"isMain":true,"body":{"system":"';
    const system = "x".repeat(65535 - prefix.length) + "😀" + "中".repeat(50000);
    const large = { ...first, body: { ...first.body, system } };
    expect(JSON.stringify(large).startsWith(prefix)).toBe(true);
    writeFileSync(join(dir, "requests.jsonl"), JSON.stringify(large) + "\n" + JSON.stringify(last));
    expect(summarizeRun(dir).systemChars).toBe(system.length);

    writeFileSync(join(dir, "requests.jsonl"), input + "\n{");
    expect(() => summarizeRun(dir)).toThrow(SyntaxError);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
