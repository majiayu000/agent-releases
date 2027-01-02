/** Run from a checkout with a freshly restored publication-state/.state snapshot. */
import { readLedgerSnapshot, postingDay, type LedgerEntry } from "../src/ledger.ts";
import { readState } from "../src/state.ts";

const { entries, pending } = readLedgerSnapshot();
if (pending.length) throw new Error("Reconcile pending X outcomes before switching publishers");
const quote = (value: string) => "'" + value.replace(/'/g, "''") + "'";
const statements: string[] = [];
for (const product of ["claude", "codex", "codex_app", "grok_build"] as const) {
  const version = readState(product);
  // Legacy snapshots predate codex_app; skip missing optional cursors.
  if (!version) {
    if (product === "codex_app") continue;
    throw new Error(`Missing cursor: ${product}`);
  }
  statements.push(`INSERT INTO cursors (product, version) VALUES (${quote(product)}, ${quote(version)});`);
}
// Retain one confirmed success per product/version, including deleted posts.
const posted = new Map<string, LedgerEntry>();
for (const entry of entries) if (!entry.dryRun && entry.tweetId) {
  // The key identifies the exported version; reuse the original ledger row.
  posted.set(`${entry.product}:${entry.version}`, entry);
  if (entry.coveredVersions) for (const version of entry.coveredVersions) {
    posted.set(`${entry.product}:${version}`, entry);
  }
}
posted.forEach((entry, key) => {
  // Remove only the known product prefix, preserving colons in version ids.
  const version = key.slice(entry.product.length + 1);
  const values = [entry.product, version, "posted", entry.text ?? "", entry.tweetId!, entry.ts, postingDay(new Date(entry.ts)), entry.ts];
  statements.push(`INSERT INTO publications (product,version,status,text,tweet_id,reserved_at,day,posted_at) VALUES (${values.map(quote).join(",")});`);
});
console.log(statements.join("\n"));
