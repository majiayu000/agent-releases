import { expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { summarizeAll } from "./summarize.ts";

function withRuns(check: (root: string) => void) {
  const root = mkdtempSync(join(tmpdir(), "compare-layout-"));
  try {
    for (const run of ["base-2", "base-1"]) {
      const dir = join(root, "2.1.352", run);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "exit-code.txt"), "0\n");
      const body = { system: "sys", tools: [], messages: [{ role: "user", content: "hi" }] };
      writeFileSync(join(dir, "requests.jsonl"), JSON.stringify({ isMain: true, body }));
    }
    check(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

for (const file of [".DS_Store", "2.1.352/result.json"]) {
  test(`comparison ignores regular file ${file} alongside directories`, () => {
    withRuns(root => {
      const expected = summarizeAll(root);
      expect(expected["2.1.352"]!.base).toMatchObject({ runs: 2, repeatable: true });
      writeFileSync(join(root, file), "not a run");
      expect(summarizeAll(root)).toEqual(expected);
    });
  });
}

test("comparison still rejects a misplaced root or an incomplete repeat", () => {
  withRuns(root => {
    const version = join(root, "2.1.352");
    expect(() => summarizeAll(version)).toThrow();
    mkdirSync(join(version, "base-3"));
    expect(() => summarizeAll(root)).toThrow();
  });
});

test("comparison does not silently omit a version without runs", () => {
  withRuns(root => {
    const version = join(root, "2.1.353");
    mkdirSync(version);
    expect(() => summarizeAll(root)).toThrow(version);
    // A completely empty comparison root still has no versions to report.
    expect(summarizeAll(version)).toEqual({});
  });
});

test("a matching third run cannot undo a mismatch or replace the first summary", () => {
  withRuns(root => {
    const version = join(root, "2.1.352");
    cpSync(join(version, "base-1"), join(version, "base-3"), { recursive: true });
    writeFileSync(join(version, "base-2", "exit-code.txt"), "1\n");
    expect(summarizeAll(root)["2.1.352"]!.base).toMatchObject({
      runs: 3, repeatable: false, summary: { exitCode: 0 },
    });

    // A mismatch settles repeatability, but later runs still need validation.
    mkdirSync(join(version, "base-4"));
    expect(() => summarizeAll(root)).toThrow();
  });
});

for (const code of ["", " \n", "bad", "1\n2", "0x0", "1.5", "-1", "256"]) {
  test(`comparison rejects invalid exit status ${JSON.stringify(code)} in a repeat`, () => {
    withRuns(root => {
      writeFileSync(join(root, "2.1.352", "base-2", "exit-code.txt"), code);
      expect(() => summarizeAll(root)).toThrow("exit-code.txt");
    });
  });
}

test("comparison keeps nonzero shell statuses and accepts a trailing newline", () => {
  withRuns(root => {
    const version = join(root, "2.1.352");
    writeFileSync(join(version, "base-1", "exit-code.txt"), "255");
    writeFileSync(join(version, "base-2", "exit-code.txt"), "255\n");
    expect(summarizeAll(root)["2.1.352"]!.base).toMatchObject({
      runs: 2, repeatable: true, summary: { exitCode: 255 },
    });
  });
});

test("sequential JSONL reads share one scratch buffer, not decoded contents", () => {
  withRuns(root => {
    for (const run of ["base-1", "base-2"]) {
      const dir = join(root, "2.1.352", run);
      writeFileSync(join(dir, "session.jsonl"), JSON.stringify({ type: "entry", text: "中".repeat(30000) }));
      writeFileSync(join(dir, "hooks.jsonl"), JSON.stringify({ hook_event_name: run }));
    }

    const original = Buffer.allocUnsafe;
    let allocations = 0;
    Buffer.allocUnsafe = function (size: number) {
      if (size === 64 * 1024) allocations++;
      return original(size);
    };
    let report;
    try { report = summarizeAll(root); }
    finally { Buffer.allocUnsafe = original; }

    expect(report["2.1.352"]!.base).toMatchObject({
      runs: 2, repeatable: false, summary: { hooks: ["base-1"], logFields: { entry: { fields: 2 } } },
    });
    expect(allocations).toBe(1);
  });
});

test("comparison rejects malformed hook names even when repeats agree", () => {
  withRuns(root => {
    for (const name of [undefined, null, false, 5, [], {}, "", " \t"]) {
      for (const run of ["base-1", "base-2"]) {
        const file = join(root, "2.1.352", run, "hooks.jsonl");
        writeFileSync(file, '{"hook_event_name":"Start"}\n' + JSON.stringify({ hook_event_name: name }));
      }
      expect(() => summarizeAll(root)).toThrow("hook_event_name");
    }
  });
});

test("comparison preserves custom hook names verbatim", () => {
  withRuns(root => {
    const names = ["Start", "  新事件  ", "Start"];
    for (const run of ["base-1", "base-2"]) {
      const file = join(root, "2.1.352", run, "hooks.jsonl");
      writeFileSync(file, names.map(name => JSON.stringify({ hook_event_name: name })).join("\n"));
    }
    expect(summarizeAll(root)["2.1.352"]!.base).toMatchObject({
      runs: 2, repeatable: true, summary: { hooks: names },
    });
  });
});

test("comparison distinguishes literal session keys from nested field paths", () => {
  withRuns(root => {
    const version = join(root, "2.1.352");
    const write = (run: string, fields: object) =>
      writeFileSync(join(version, run, "session.jsonl"), JSON.stringify({ type: "entry", ...fields }));
    write("base-1", { meta: {}, "meta.id": 1 });
    write("base-2", { meta: { id: 1 } });
    expect(summarizeAll(root)["2.1.352"]!.base).toMatchObject({ runs: 2, repeatable: false });

    for (const run of ["base-1", "base-2"]) {
      write(run, { meta: { id: 1 }, "meta.id": 2, items: [{ name: "x" }], "items[].name": "y" });
    }
    expect(summarizeAll(root)["2.1.352"]!.base).toMatchObject({
      repeatable: true, summary: { logFields: { entry: { fields: 7 } } },
    });
  });
});

test("a tool error and success with identical output are not repeatable", () => {
  withRuns(root => {
    const write = (run: string, is_error?: boolean) => {
      const result = { type: "tool_result", tool_use_id: "toolu_fail", content: "same", is_error };
      const body = { system: "sys", tools: [], messages: [{ role: "user", content: [result] }] };
      writeFileSync(join(root, "2.1.352", run, "requests.jsonl"), JSON.stringify({ isMain: true, body }));
    };
    const report = () => summarizeAll(root)["2.1.352"]!.base!;
    write("base-1", true);
    write("base-2", false);
    expect(report().repeatable).toBe(false);
    write("base-2", true);
    expect(report()).toMatchObject({
      repeatable: true, summary: { results: { toolu_fail: { chars: 4, isError: true } } },
    });
    write("base-1");
    write("base-2", false);
    expect(report().repeatable).toBe(true);
    expect(report().summary.results.toolu_fail).not.toHaveProperty("isError");
  });
});

test("consecutive repeats serialize their baseline once without changing the report", () => {
  withRuns(root => {
    const version = join(root, "2.1.352");
    for (let i = 3; i <= 32; i++) {
      cpSync(join(version, "base-1"), join(version, `base-${i}`), { recursive: true });
    }
    const original = JSON.stringify;
    let serializations = 0;
    JSON.stringify = function (value: unknown, ...args: unknown[]) {
      if (value && typeof value === "object" && "exitCode" in value && "logFields" in value) {
        serializations++;
      }
      return Reflect.apply(original, JSON, [value, ...args]);
    } as typeof JSON.stringify;
    let report;
    try { report = summarizeAll(root); }
    finally { JSON.stringify = original; }
    expect(report["2.1.352"]!.base).toMatchObject({ runs: 32, repeatable: true });
    expect(serializations).toBe(32);
  });
});

test("interleaved suite names never share a comparison baseline", () => {
  withRuns(root => {
    const version = join(root, "2.1.352");
    cpSync(join(version, "base-1"), join(version, "base-3"), { recursive: true });
    for (const run of ["base-1-1", "base-1-2"]) {
      const dir = join(version, run);
      cpSync(join(version, "base-1"), dir, { recursive: true });
      writeFileSync(join(dir, "hooks.jsonl"), '{"hook_event_name":"Other"}');
    }
    const report = summarizeAll(root)["2.1.352"]!;
    expect(report.base).toMatchObject({ runs: 3, repeatable: true, summary: { hooks: [] } });
    expect(report["base-1"]).toMatchObject({ runs: 2, repeatable: true, summary: { hooks: ["Other"] } });
  });
});
