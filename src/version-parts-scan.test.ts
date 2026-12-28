import { expect, test } from "bun:test";
import { compareVersionIds, versionBumpKind } from "./versions.ts";

test("version comparisons avoid splitting the whole identifier into empty fragments", () => {
  const left = "1.2.3";
  const right = "1.2.4";
  const split = String.prototype.split;
  let calls = 0;
  String.prototype.split = function (this: string, ...args: unknown[]) {
    if (String(this) === left || String(this) === right) calls++;
    return Reflect.apply(split, this, args);
  };
  let result: number;
  try {
    result = compareVersionIds(left, right);
  } finally {
    String.prototype.split = split;
  }
  expect(result).toBe(-1);
  expect(calls).toBe(0);
});

test("direct digit runs preserve existing version order and bump labels", () => {
  const parts = (v: string) => v.replace(/^rust-v/i, "").replace(/^v/i, "").split(/[^0-9]+/).filter(Boolean).map(p => Number.parseInt(p, 10));
  function order(a: number[], b: number[]) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const x = a[i] ?? 0, y = b[i] ?? 0;
      if (x !== y) return x < y ? -1 : 1;
    }
    return 0;
  }
  const inputs = ["", "rust-v", "beta", "v1", "vv1", "v001.00", "rust-V2.1.1", "26.908", "1.0.0", "1..2", "1-alpha2", "1\n2", "１.٢.3", "9".repeat(320), "9".repeat(321)+".2"];
  let state = 12345;
  const fragments = ["", "0", "1", "23", "rust-v", "v", ".", "-", "😀", "beta", "/", " ", "1", "٢"];
  for (let i=0;i<80;i++) {
    let value="";
    for (let j=0;j<8;j++) { state=(Math.imul(state,1664525)+1013904223)>>>0; value+=fragments[state%fragments.length]; }
    inputs.push(value);
  }
  for (const a of inputs) for (const b of inputs) {
    const pa=parts(a), pb=parts(b), cmp=order(pa,pb);
    expect(compareVersionIds(a,b)).toBe(cmp);
    const kind = !b || !pa.length || !pb.length || cmp===0 ? "unknown" : pa[0]!==pb[0] ? "major" : Math.max(pa.length,pb.length)>=3 && (pa[1]??0)!==(pb[1]??0) ? "minor" : "patch";
    expect(versionBumpKind(a,b)).toBe(kind);
  }
});
