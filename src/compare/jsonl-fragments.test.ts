import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { summarizeRun } from "./summarize.ts";

test("only reassemble JSONL records that span reads", () => {
  const dir = mkdtempSync(join(tmpdir(), "compare-fragments-"));
  try {
    writeFileSync(join(dir, "exit-code.txt"), "0");
    const main = { isMain: true, body: { system: "", tools: [], messages: [] } };
    writeFileSync(join(dir, "requests.jsonl"), JSON.stringify(main));
    const event = (name: string) => JSON.stringify({ hook_event_name: name });
    const short = event("short");
    const wide = "z".repeat(70000);
    // End the first read with LF, then split one record across two reads.
    const boundary = (short + "\n").padEnd(65535, " ") + "\n";
    writeFileSync(join(dir, "hooks.jsonl"), boundary + short + "\r\n" + event(wide) + "\n" + short + "\n");

    let shortJoins = 0;
    const original = Array.prototype.join;
    Array.prototype.join = function (separator?: string) {
      if (separator === "" && this.length === 1 && this[0] === short) shortJoins++;
      return original.call(this, separator);
    };
    try {
      expect(summarizeRun(dir).hooks).toEqual(["short", "short", wide, "short"]);
    } finally {
      Array.prototype.join = original;
    }
    expect(shortJoins).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
