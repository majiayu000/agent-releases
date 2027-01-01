import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("D1 export parses each ledger row once and refuses unresolved replies", () => {
  const cwd = mkdtempSync(join(tmpdir(), "export-snapshot-"));
  try {
    mkdirSync(join(cwd, ".state"));
    for (const product of ["claude", "codex", "grok_build"]) {
      writeFileSync(join(cwd, ".state", `last_posted_${product}.txt`), "1.0.1\n");
    }
    // Count only our fixture's ledger parses, in the child process.
    const probe = join(cwd, "probe.js");
    writeFileSync(probe, `
      const parse = JSON.parse;
      let count = 0;
      JSON.parse = (text, reviver) => {
        const value = parse(text, reviver);
        if (value?.runId === "export-fixture") count++;
        return value;
      };
      process.on("exit", () => console.error("fixture rows parsed:", count));
    `);
    const run = (rows: object[]) => {
      writeFileSync(join(cwd, ".state/posted.jsonl"), rows.map(row => JSON.stringify(row)).join("\n"));
      return Bun.spawnSync([process.execPath, "--preload", probe,
        join(import.meta.dir, "../scripts/export-d1.ts")], { cwd });
    };
    const pending = {
      ts: "2026-01-01T16:00:00Z", product: "claude", version: "1.0.1", runId: "export-fixture",
      dryRun: false, tweetId: "123", replyPending: true,
    };
    const confirmed = { ...pending, replyPending: false, coveredVersions: ["1.0.0", "1.0.1"] };
    const preview = { ...confirmed, dryRun: true, tweetId: "456" };
    const blocked = run([pending, preview]);
    expect(blocked.exitCode).not.toBe(0);
    expect(blocked.stderr.toString()).toContain("Reconcile pending X outcomes");
    expect(blocked.stdout.length).toBe(0);

    const exported = run([pending, confirmed, preview]);
    expect(exported.exitCode).toBe(0);
    const sql = exported.stdout.toString();
    expect(sql.match(/INSERT INTO cursors/g)).toHaveLength(3);
    expect(sql.match(/'123'/g)).toHaveLength(2);
    expect(sql).not.toContain("'456'");
    expect(exported.stderr.toString()).toContain("fixture rows parsed: 3\n");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
