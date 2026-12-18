import { expect, test } from "bun:test";
import { weightedXLength } from "./x-length.ts";

test("scores the original spans without copying a URL-stripped string", () => {
  const sample = "😀 A HTTP://example.test/p?x=1\t中https://example.test/x\nẞ";
  let copies = 0;
  const original = String.prototype.replace;
  String.prototype.replace = new Proxy(original, {
    apply(target, receiver, args) {
      if (receiver === sample) copies++;
      return Reflect.apply(target, receiver, args);
    },
  });
  let weight: number;
  try {
    weight = weightedXLength(sample);
  } finally {
    String.prototype.replace = original;
  }
  expect(weight).toBe(57);
  expect(copies).toBe(0);
});

test("preserves mixed characters and repeat calls with or without links", () => {
  for (let i = 0; i < 3; i++) {
    expect(weightedXLength("https://a.test 😀\ud800")).toBe(28);
    expect(weightedXLength("😀中\udc00A")).toBe(7);
    expect(weightedXLength("")).toBe(0);
  }
});
