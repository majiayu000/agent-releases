/**
 * Append-only post ledger (.state/posted.jsonl).
 * Commit step must include .state/ (including this ledger) so de-dupe survives across runs.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "fs";
import { dirname } from "path";
import type { Product } from "./sources/types.ts";

export const LEDGER_PATH = ".state/posted.jsonl";

export type LedgerEntry = {
  ts: string;
  product: Product;
  version: string;
  /** Bundle identities retained when an operator confirms the reserved post. */
  coveredVersions?: string[];
  tweetId?: string;
  /** A known root ID is still pending until its official reply is confirmed. */
  replyPending?: boolean;
  issueUrl?: string;
  dryRun: boolean;
  /** Durable reservation: missing tweetId or replyPending needs reconciliation. */
  runId?: string;
  text?: string;
};

export function readLedger(): LedgerEntry[] {
  if (!existsSync(LEDGER_PATH)) throw new Error("Missing posted.jsonl: restore publication history before running");
  const out: LedgerEntry[] = [];
  // Retain the source string and parsed entries, not a second array
  // containing every line. Keep validation after parsing all records.
  const text = readFileSync(LEDGER_PATH, "utf8");
  let start = 0;
  while (start < text.length) {
    const newline = text.indexOf("\n", start);
    const end = newline === -1 ? text.length : newline;
    const t = text.slice(start, end).trim();
    start = end + 1;
    if (!t) continue;
    try {
      out.push(JSON.parse(t) as LedgerEntry);
    } catch {
      throw new Error("Invalid posted.jsonl: refusing to publish with unreadable history");
    }
  }
  for (const entry of out) {
    if (!entry || !["claude", "codex", "codex_app", "grok_build"].includes(entry.product) ||
        typeof entry.version !== "string" || !entry.version ||
        (entry.coveredVersions !== undefined && (!Array.isArray(entry.coveredVersions) ||
          entry.coveredVersions.some(version => typeof version !== "string" || !version))) ||
        typeof entry.dryRun !== "boolean" || typeof entry.ts !== "string" || !Number.isFinite(Date.parse(entry.ts)) ||
        (entry.tweetId !== undefined && (typeof entry.tweetId !== "string" || !/^\d+$/.test(entry.tweetId))) ||
        (entry.replyPending !== undefined && typeof entry.replyPending !== "boolean")) {
      throw new Error("Invalid posted.jsonl entry: refusing to publish");
    }
  }
  return out;
}

export function pendingPosts(): LedgerEntry[] {
  return readLedgerSnapshot().pending;
}

/** Keep the pending check and its input together for the offline D1 exporter. */
export function readLedgerSnapshot() {
  const entries = readLedger();
  const latest = new Map<string, LedgerEntry>();
  for (const entry of entries) {
    if (!entry.dryRun) latest.set(`${entry.product}:${entry.version}`, entry);
  }
  const pending = [...latest.values()].filter((entry) => !entry.tweetId || entry.replyPending);
  return { entries, pending };
}

let postingDayFormatter: Intl.DateTimeFormat | undefined;

export function postingDay(date: Date): string {
  postingDayFormatter ??= new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" });
  return postingDayFormatter.format(date);
}

export function dailyPostCount(now: Date): number {
  const latest = new Map<string, LedgerEntry>();
  for (const entry of readLedger()) {
    if (!entry.dryRun) latest.set(`${entry.product}:${entry.version}`, entry);
  }
  const keys = new Set<string>();
  for (const entry of latest.values()) {
    if (postingDay(new Date(entry.ts)) === postingDay(now)) {
      keys.add(`${entry.product}:${entry.tweetId ? `tweet:${entry.tweetId}` : `pending:${entry.version}`}`);
    }
  }
  return keys.size;
}

/** Live (non-dryRun) entry with a tweetId for this product+version. */
export function hasPostedLive(product: Product, version: string): boolean {
  return readLedger().some(
    (e) =>
      e.product === product &&
      (e.version === version || e.coveredVersions?.includes(version)) &&
      Boolean(e.tweetId) &&
      !e.replyPending &&
      e.dryRun === false,
  );
}

export function appendLedger(...entries: LedgerEntry[]): void {
  mkdirSync(dirname(LEDGER_PATH), { recursive: true });
  appendFileSync(LEDGER_PATH, entries.map(entry => JSON.stringify(entry) + "\n").join(""), "utf8");
}
