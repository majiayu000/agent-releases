import { expect, test } from "bun:test";
import { versionBumpKind } from "./versions.ts";

test("classifies a bump without reparsing the numeric components", () => {
  let parsed = 0;
  const parseInt = Number.parseInt;
  let kind: ReturnType<typeof versionBumpKind>;
  Number.parseInt = (text, radix) => {
    parsed++;
    return parseInt(text, radix);
  };
  try {
    kind = versionBumpKind("rust-v0.154.0", "rust-v0.153.4");
  } finally {
    Number.parseInt = parseInt;
  }
  expect(kind).toBe("minor");
  expect(parsed).toBe(6);
});

test("preserves opaque, unequal-length, and two-part version handling", () => {
  expect(versionBumpKind("channel", "beta")).toBe("unknown");
  expect(versionBumpKind("v1.0.0", "1")).toBe("unknown");
  expect(versionBumpKind("1", "1.0.1")).toBe("patch");
  expect(versionBumpKind("1.2", "1")).toBe("patch");
  expect(versionBumpKind("1.2.0", "1")).toBe("minor");
  expect(versionBumpKind("26.909", "26.908")).toBe("patch");
  expect(versionBumpKind("2.0.0", "1.9.9")).toBe("major");
});
