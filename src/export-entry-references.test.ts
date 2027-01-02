import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("offline D1 export indexes source entries without cloning one per covered version", () => {
  const cwd = mkdtempSync(join(tmpdir(), "export-references-"));
  try {
    mkdirSync(join(cwd, ".state"));
    for (const product of ["claude", "codex", "grok_build"]) {
      writeFileSync(join(cwd, ".state", `last_posted_${product}.txt`), "1.0.1\n");
    }
    const probe = join(cwd, "probe.js");
    writeFileSync(probe, `
      const parse = JSON.parse;
      const set = Map.prototype.set;
      const sources = new WeakSet();
      let parsed = 0, copies = 0, retained = 0;
      JSON.parse = function(...args) {
        const value = Reflect.apply(parse, this, args);
        if (value?.runId === "reference-fixture") {
          sources.add(value);
          parsed++;
        }
        return value;
      };
      Map.prototype.set = function(key, value) {
        if (value?.runId === "reference-fixture") {
          if (sources.has(value)) retained++;
          else copies++;
        }
        return Reflect.apply(set, this, [key, value]);
      };
      process.on("exit", () => console.error("parsed:", parsed, "source references:", retained, "copies:", copies));
    `);
    const rows = Array.from({ length: 2048 }, (_, i) => ({
      product: "claude", version: `1.0.${i}`, ts: "2026-01-01T16:00:00Z",
      tweetId: String(i + 1), dryRun: false, runId: "reference-fixture",
      coveredVersions: [`older:${i}`, `old'${i}`], text: "synthetic ' quote\nline",
    }));
    writeFileSync(join(cwd, ".state/posted.jsonl"), rows.map(row => JSON.stringify(row)).join("\n"));
    const run = Bun.spawnSync([process.execPath, "--preload", probe,
      join(import.meta.dir, "../scripts/export-d1.ts")], { cwd });
    expect(run.exitCode).toBe(0);
    const sql = run.stdout.toString();
    expect(sql.match(/INSERT INTO publications/g)).toHaveLength(6144);
    expect(sql.match(/INSERT INTO cursors/g)).toHaveLength(3);
    expect(sql).toContain("'older:2047'");
    expect(sql).toContain("'old''2047'");
    expect(sql).toContain("'synthetic '' quote\nline'");
    const receipt = run.stderr.toString().trim();
    console.error(receipt);
    // One snapshot index write per row plus one exporter index write per
    // primary/covered version, all retaining the original parsed object.
    expect(receipt).toBe("parsed: 2048 source references: 8192 copies: 0");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
