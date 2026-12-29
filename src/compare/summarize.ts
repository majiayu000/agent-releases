/**
 * Turn raw runs into numbers that are safe to publish: sizes, names and
 * hashes. The clients' own prompt text stays out of the output.
 * usage: bun src/compare/summarize.ts <raw dir> > result.json
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

type Block = { type: string; text?: string; content?: unknown; tool_use_id?: string };
type Json = Record<string, any>;

export interface RunSummary {
  exitCode: number;
  systemChars: number;
  firstMessagesChars: number;
  toolChars: Record<string, number>;
  settings: string;
  results: Record<string, { chars: number; hash: string }>;
  notices: { afterCall: number; chars: number; hash: string }[];
  /** Sizes the client asked the API to count before returning a big file. */
  tokenChecks: number[];
  hooks: string[];
  /** For each kind of session log record: how many different fields, and a hash of their names. */
  logFields: Record<string, { fields: number; hash: string }>;
}

const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 12);

/** Remove what differs between two runs of the same version. */
export const normalize = (text: string): string =>
  text
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<session>")
    .replace(/tool-results\/\w+\.txt/g, "tool-results/<file>.txt")
    .replace(/cc_version=[\w.]+/g, "cc_version=<version>");

const blocks = (content: unknown): Block[] =>
  typeof content === "string" ? [{ type: "text", text: content }] : (content as Block[]);
// String content is already plain text; no synthetic block is needed.
const plain = (content: unknown): string => {
  if (typeof content === "string") return content;
  const items = content as Block[];
  if (items.length === 1 && typeof items[0]?.text === "string") return items[0].text;
  return items.map((b) => b.text ?? "").join("");
};

/** Paths of every key in a record. Tool schemas are left out: they are counted under toolChars. */
export function fieldPaths(value: unknown, prefix = "", into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) fieldPaths(v, `${prefix}[]`, into);
  else if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value)) {
      const path = prefix ? `${prefix}.${k}` : k;
      into.add(path);
      if (k !== "tools" && k !== "tool_input") fieldPaths(v, path, into);
    }
  return into;
}

const lines = (path: string): Json[] =>
  existsSync(path) ? readFileSync(path, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)) : [];

export function summarizeRequests(requests: Json[]): Omit<RunSummary, "exitCode" | "hooks" | "logFields"> {
  let firstMain: Json | undefined;
  let lastMain: Json | undefined;
  const tokenChecks: number[] = [];
  // Only the first and last main requests contribute to the report. Keep
  // those references and collect actual token checks in one pass.
  requests.forEach((r) => {
    if (r.isMain) {
      firstMain ??= r;
      lastMain = r;
    }
    if (typeof r.countTokens === "number") tokenChecks.push(r.countTokens);
  });
  const first = firstMain?.body;
  const last = lastMain?.body;
  if (!first || !last) throw new Error("the client sent no main request");
  const results: RunSummary["results"] = {};
  const notices: RunSummary["notices"] = [];
  let calls = 0;
  for (const [i, message] of (last.messages as Json[]).entries()) {
    for (const block of blocks(message.content)) {
      if (block.type === "tool_result") {
        calls++;
        const text = normalize(plain(block.content));
        results[block.tool_use_id!] = { chars: text.length, hash: hash(text) };
      } else if (block.type === "text" && i >= first.messages.length && message.role !== "assistant") {
        notices.push({ afterCall: calls, chars: block.text!.length, hash: hash(block.text!) });
      }
    }
  }
  const { system, tools, messages, metadata, ...settings } = first;
  return {
    systemChars: normalize(plain(system)).length,
    firstMessagesChars: messages.reduce((n: number, m: Json) => n + normalize(plain(m.content)).length, 0),
    toolChars: Object.fromEntries(tools.map((t: Json) => [t.name, JSON.stringify(t).length])),
    settings: hash(JSON.stringify({ settings, beta: firstMain!.beta })),
    results,
    notices,
    tokenChecks,
  };
}

export function summarizeRun(dir: string): RunSummary {
  const logFields: Record<string, Set<string>> = {};
  for (const record of lines(join(dir, "session.jsonl"))) fieldPaths(record, "", (logFields[record.type] ??= new Set()));
  return {
    exitCode: Number(readFileSync(join(dir, "exit-code.txt"), "utf8")),
    ...summarizeRequests(lines(join(dir, "requests.jsonl"))),
    hooks: lines(join(dir, "hooks.jsonl")).map((h) => h.hook_event_name),
    logFields: Object.fromEntries(Object.entries(logFields).sort().map(([k, v]) => [k, { fields: v.size, hash: hash([...v].sort().join("\n")) }])),
  };
}

/** One summary per version and suite. Repeats have to agree, or the result cannot be trusted. */
export function summarizeAll(root: string) {
  const out: Record<string, Record<string, { runs: number; repeatable: boolean; summary: RunSummary }>> = {};
  for (const version of readdirSync(root).sort()) {
    for (const run of readdirSync(join(root, version)).sort()) {
      const suite = run.replace(/-\d+$/, "");
      const summary = summarizeRun(join(root, version, run));
      const entry = ((out[version] ??= {})[suite] ??= { runs: 0, repeatable: true, summary });
      entry.runs++;
      if (JSON.stringify(entry.summary) !== JSON.stringify(summary)) entry.repeatable = false;
    }
  }
  return out;
}

if (import.meta.main) console.log(JSON.stringify(summarizeAll(process.argv[2]!), null, 1));
