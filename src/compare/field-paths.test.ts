import { expect, test } from "bun:test";
import { fieldPaths } from "./summarize.ts";

test("session field indexing avoids temporary key/value pairs for repeated blocks", () => {
  const content = Array.from({ length: 1024 }, (_, i) => ({
    type: "text", text: String(i), tool_input: { hidden: i },
  }));
  const record = { type: "entry", content, tools: [{ hidden: 1 }] };
  const original = Object.entries;
  let pairs = 0;
  Object.entries = function (value: object) {
    const entries = original(value);
    if (value === record || (value as { type?: string }).type === "text") pairs += entries.length;
    return entries;
  } as typeof Object.entries;
  let paths;
  try {
    paths = fieldPaths(record);
  } finally {
    Object.entries = original;
  }
  expect([...paths]).toEqual(["type", "content", "content[].type", "content[].text", "content[].tool_input", "tools"]);
  expect(pairs).toBe(0);
});
