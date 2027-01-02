import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const entry = (i: number) => ({
  ts: "2026-01-01T16:00:00Z", product: "claude",
  version: `1.0.${i}`, dryRun: false, tweetId: String(i + 1),
  runId: "line-scan-fixture", text: "synthetic ' note\nline",
});

test("offline export does not retain a split array of all ledger lines", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ledger-line-scan-"));
  try {
    mkdirSync(join(cwd, ".state"));
    for (const product of ["claude", "codex", "grok_build"]) {
      writeFileSync(join(cwd, ".state", `last_posted_${product}.txt`), "1.0.1\n");
    }
    const probe = join(cwd, "probe.js");
    writeFileSync(probe, `
      const split = String.prototype.split;
      const parse = JSON.parse;
      let slots = 0, parsed = 0;
      String.prototype.split = function(...args) {
        const result = Reflect.apply(split, this, args);
        if (args[0] === "\\n" && String(this).includes('"runId":"line-scan-fixture"')) slots += result.length;
        return result;
      };
      JSON.parse = function(...args) {
        const result = Reflect.apply(parse, this, args);
        if (result?.runId === "line-scan-fixture") parsed++;
        return result;
      };
      process.on("exit", () => console.error("ledger split slots:", slots, "parsed:", parsed));
    `);
    const rows = Array.from({ length: 4096 }, (_, i) => entry(i));
    const receipts: string[] = [];
    for (const contents of [
      rows.map(row => JSON.stringify(row)).join("\n") + "\n",
      // CRLF, whitespace/blank lines and final line without newline.
      " \r\n" + rows.map(row => JSON.stringify(row)).join("\r\n\r\n"),
    ]) {
      writeFileSync(join(cwd, ".state/posted.jsonl"), contents);
      const run = Bun.spawnSync([process.execPath, "--preload", probe,
        join(import.meta.dir, "../scripts/export-d1.ts")], { cwd });
      expect(run.exitCode).toBe(0);
      const sql = run.stdout.toString();
      expect(sql.match(/INSERT INTO publications/g)).toHaveLength(4096);
      expect(sql.match(/INSERT INTO cursors/g)).toHaveLength(3);
      expect(sql).toContain("synthetic '' note\nline");
      expect(sql).toContain("'2026-01-02'");
      const receipt = run.stderr.toString().trim();
      console.error(receipt);
      receipts.push(receipt);
    }
    expect(receipts).toEqual(Array(2).fill("ledger split slots: 0 parsed: 4096"));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("ledger line scan retains validation error priority and exact parsed values", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ledger-line-controls-"));
  try {
    mkdirSync(join(cwd, ".state"));
    const script = join(cwd, "read.ts");
    writeFileSync(script, `
      import { readLedger } from ${JSON.stringify(join(import.meta.dir, "ledger.ts"))};
      try { console.log(JSON.stringify(readLedger())); }
      catch (error) { console.log(error.message); }
    `);
    const run = (contents: string) => {
      writeFileSync(join(cwd, ".state/posted.jsonl"), contents);
      const result = Bun.spawnSync([process.execPath, script], { cwd });
      expect(result.exitCode).toBe(0);
      return result.stdout.toString().trim();
    };
    const rows = [entry(0), { ...entry(1), coveredVersions: ["1.0.0", "1.0.1"] }];
    expect(run(" \r\n" + JSON.stringify(rows[0]) + "\r\n\n " + JSON.stringify(rows[1]) + "\t")).toBe(JSON.stringify(rows));
    expect(run("\r\n \n")).toBe("[]");
    expect(run(JSON.stringify({ ...entry(0), dryRun: "invalid" }))).toBe("Invalid posted.jsonl entry: refusing to publish");
    // Existing API first parses all lines, then validates entries. A later
    // unreadable line must take priority over an earlier invalid entry.
    expect(run(JSON.stringify({ ...entry(0), dryRun: "invalid" }) + "\n{broken")).toBe("Invalid posted.jsonl: refusing to publish with unreadable history");
    expect(run(JSON.stringify(entry(0)) + "\nnull")).toBe("Invalid posted.jsonl entry: refusing to publish");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
