import { expect, test } from "bun:test";
import { fetchClaudeSince } from "./sources/claude.ts";

async function readNotes(changelog: string) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    if (String(input).endsWith("CHANGELOG.md")) return new Response(changelog);
    return Response.json([
      { tag_name: "v2.0.1", body: "See changelog" },
      { tag_name: "v2.0.0", body: "Prior release" },
    ]);
  }) as typeof fetch;
  try {
    return (await fetchClaudeSince("2.0.0"))[0]?.notes;
  } finally {
    globalThis.fetch = original;
  }
}

test("an example version heading does not replace the actual release section", async () => {
  const changelog = [
    "## 2.0.2", "````md", "```", "## 2.0.1", "Example", "```", "````",
    "## 2.0.1", "- Added project picker", "## 2.0.0", "- Older change",
  ].join("\n");
  expect(await readNotes(changelog)).toBe("- Added project picker");
});

test("a heading inside a fenced example does not truncate short-body fallback notes", async () => {
  const section = ["- Added templates", "  ~~~md", "## Usage", "  ~~~~", "- Added shortcuts"].join("\r\n");
  expect(await readNotes("## 2.0.1\r\n" + section + "\r\n## 2.0.0\r\n- Older")).toBe(section);
});

test("an example alone is not a changelog section for the selected tag", async () => {
  expect(await readNotes("~~~md\n## 2.0.1\nExample\n~~~")).toBe("See changelog");
});
