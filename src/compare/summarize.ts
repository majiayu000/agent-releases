/**
 * Turn raw runs into numbers that are safe to publish: sizes, names and
 * hashes. The clients' own prompt text stays out of the output.
 * usage: bun src/compare/summarize.ts <raw dir> > result.json
 */
import { createHash } from "node:crypto";
import { closeSync, existsSync, openSync, readFileSync, readdirSync, readSync } from "node:fs";
import { join } from "node:path";
import { StringDecoder } from "node:string_decoder";

type Block = { type: string; text?: string; content?: unknown; tool_use_id?: string; is_error?: boolean };
type Json = Record<string, any>;

export interface RunSummary {
  exitCode: number;
  systemChars: number;
  firstMessagesChars: number;
  toolChars: Record<string, number>;
  settings: string;
  results: Record<string, { chars: number; hash: string; isError?: true }>;
  notices: { afterCall: number; chars: number; hash: string }[];
  /** Sizes the client asked the API to count before returning a big file. */
  tokenChecks: number[];
  hooks: string[];
  /** For each kind of session log record: how many different fields, and a hash of their names. */
  logFields: Record<string, { fields: number; hash: string }>;
}

const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 12);

/** Remove what differs between two runs of the same version. */
export const normalize = (text: string): string => {
  // Both session IDs and tool-results paths require a hyphen.
  if (text.includes("-")) {
    text = text
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<session>")
      .replace(/tool-results\/\w+\.txt/g, "tool-results/<file>.txt");
  }
  return text.includes("cc_version=") ? text.replace(/cc_version=[\w.]+/g, "cc_version=<version>") : text;
};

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
    // Session records are parsed JSON. Enumerate keys without building a pair per field.
    for (const k of Object.keys(value)) {
      // A literal "meta.id" must not merge with id nested under meta.
      // Quote ambiguous keys only; ordinary paths keep their existing hashes.
      const key = !k || /[.\[\n\uD800-\uDFFF]/u.test(k) ? "[" + JSON.stringify(k) + "]" : k;
      const path = prefix ? `${prefix}.${key}` : key;
      into.add(path);
      if (k !== "tools" && k !== "tool_input") fieldPaths((value as Json)[k], path, into);
    }
  return into;
}

// Only hold one chunk and any unfinished record, not every request body.
function* lines(path: string, buffer: Buffer): Generator<Json> {
  if (!existsSync(path)) return;
  const decoder = new StringDecoder("utf8");
  const pieces: string[] = [];
  const fd = openSync(path, "r");
  try {
    let count: number;
    while ((count = readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      const chunk = decoder.write(buffer.subarray(0, count));
      let start = 0;
      for (let end = chunk.indexOf("\n"); end !== -1; end = chunk.indexOf("\n", start)) {
        let line = chunk.slice(start, end);
        // Only records that started in an earlier chunk need reassembly.
        if (pieces.length) {
          pieces.push(line);
          line = pieces.join("");
          pieces.length = 0;
        }
        if (line.trim()) yield JSON.parse(line);
        start = end + 1;
      }
      if (start < chunk.length) pieces.push(chunk.slice(start));
    }
    const tail = pieces.join("") + decoder.end();
    if (tail.trim()) yield JSON.parse(tail);
  } finally {
    closeSync(fd);
  }
}

export function summarizeRequests(requests: Iterable<Json>): Omit<RunSummary, "exitCode" | "hooks" | "logFields"> {
  let firstMain: Json | undefined;
  let lastMain: Json | undefined;
  const tokenChecks: number[] = [];
  // Only the first and last main requests contribute to the report. Keep
  // those references and collect actual token checks in one pass.
  const collect = (r: Json) => {
    if (r.isMain) {
      firstMain ??= r;
      lastMain = r;
    }
    if (typeof r.countTokens === "number") tokenChecks.push(r.countTokens);
  };
  if (Array.isArray(requests)) requests.forEach(collect);
  else for (const record of requests) collect(record);
  const first = firstMain?.body;
  const last = lastMain?.body;
  if (!first || !last) throw new Error("the client sent no main request");
  const results: RunSummary["results"] = Object.create(null);
  const notices: RunSummary["notices"] = [];
  let calls = 0;
  for (const [i, message] of (last.messages as Json[]).entries()) {
    for (const block of blocks(message.content)) {
      if (block.type === "tool_result") {
        // The final request contains the whole history. A second result
        // under the same id would silently overwrite the first one.
        const id = block.tool_use_id;
        if (typeof id !== "string" || !id.trim()) throw new Error("invalid tool_use_id in tool_result");
        if (Object.hasOwn(results, id)) throw new Error("duplicate tool_use_id in tool_result");
        calls++;
        const text = normalize(plain(block.content));
        // A failed call can have the same output as a success (including no text).
        // Keep the existing shape for both omitted and explicit false flags.
        results[id] = {
          chars: text.length,
          hash: hash(text),
          ...(block.is_error === true ? { isError: true } : {}),
        };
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

function readExitCode(path: string): number {
  // run-one.sh writes a shell status. An empty file is not a successful run.
  const raw = readFileSync(path, "utf8").trim();
  const code = Number(raw);
  if (!/^\d+$/.test(raw) || code > 255) throw new Error(`invalid exit status in ${path}`);
  return code;
}

const readBuffer = () => Buffer.allocUnsafe(64 * 1024);

export function summarizeRun(dir: string): RunSummary {
  return summarizeRunWithBuffer(dir, readBuffer());
}

function summarizeRunWithBuffer(dir: string, buffer: Buffer): RunSummary {
  const hooksPath = join(dir, "hooks.jsonl");
  const logFields: Record<string, Set<string>> = {};
  for (const record of lines(join(dir, "session.jsonl"), buffer)) fieldPaths(record, "", (logFields[record.type] ??= new Set()));
  return {
    exitCode: readExitCode(join(dir, "exit-code.txt")),
    ...summarizeRequests(lines(join(dir, "requests.jsonl"), buffer)),
    hooks: Array.from(lines(hooksPath, buffer), (record, index) => {
      const name = record?.hook_event_name;
      if (typeof name !== "string" || !name.trim()) {
        throw new Error(`invalid hook_event_name in ${hooksPath} (record ${index + 1})`);
      }
      return name;
    }),
    logFields: Object.fromEntries(Object.entries(logFields).sort().map(([k, v]) => [k, { fields: v.size, hash: hash([...v].sort().join("\n")) }])),
  };
}

// Ignore sibling files such as .DS_Store or a saved report. Keep links and
// unknown entry types so traversal still reports broken or incomplete runs.
function comparisonEntries(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const names = entries.filter(entry => !entry.isFile()).map(entry => entry.name);
  // A run directory passed at the wrong level must not become an empty report.
  if (entries.length && !names.length) throw new Error(`expected subdirectories in ${dir}`);
  return names.sort();
}

/** One summary per version and suite. Repeats have to agree, or the result cannot be trusted. */
export function summarizeAll(root: string) {
  const out: Record<string, Record<string, { runs: number; repeatable: boolean; summary: RunSummary }>> = {};
  // Each file is consumed synchronously before the next one starts. Only
  // the byte buffer is shared; UTF-8 decoding and fragments stay file-local.
  let buffer: Buffer | undefined;
  for (const version of comparisonEntries(root)) {
    const versionDir = join(root, version);
    const runs = comparisonEntries(versionDir);
    // An empty version would otherwise disappear from an apparently complete report.
    if (!runs.length) throw new Error(`no runs in ${versionDir}`);
    // Keep at most one serialized comparison baseline, for consecutive
    // runs of the same suite. Interleaving suites can recompute it as needed.
    let previousSuite: string | undefined;
    let firstSummary: string | undefined;
    for (const run of runs) {
      const suite = run.replace(/-\d+$/, "");
      if (suite !== previousSuite) {
        previousSuite = suite;
        firstSummary = undefined;
      }
      const summary = summarizeRunWithBuffer(join(versionDir, run), buffer ??= readBuffer());
      const entry = ((out[version] ??= {})[suite] ??= { runs: 0, repeatable: true, summary });
      entry.runs++;
      // Only a repeat can disagree, and a later match cannot undo a mismatch.
      if (entry.runs > 1 && entry.repeatable) {
        firstSummary ??= JSON.stringify(entry.summary);
        entry.repeatable = firstSummary === JSON.stringify(summary);
        if (!entry.repeatable) firstSummary = undefined;
      }
    }
  }
  return out;
}

if (import.meta.main) console.log(JSON.stringify(summarizeAll(process.argv[2]!), null, 1));
