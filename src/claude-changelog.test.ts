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

test("an empty changelog is fetched only once per release lookup", async () => {
  const original = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    if (String(input).endsWith("CHANGELOG.md")) {
      requests++;
      return new Response("");
    }
    return Response.json([
      { tag_name: "v2.0.2", body: "Second short note" },
      { tag_name: "v2.0.1", body: "First short note" },
      { tag_name: "v2.0.0", body: "Prior release" },
    ]);
  }) as typeof fetch;
  try {
    expect((await fetchClaudeSince("2.0.0")).map((release) => release.notes))
      .toEqual(["First short note", "Second short note"]);
    const walkRequests = requests;
    requests = 0;
    expect((await fetchClaudeSince(null)).map((release) => release.notes))
      .toEqual(["Second short note"]);
    expect([walkRequests, requests]).toEqual([1, 1]);
  } finally {
    globalThis.fetch = original;
  }
});

test("a version heading may use optional Markdown closing hashes", async () => {
  const md = "## 2.0.1 ###\r\n- Added project picker\r\n## 2.0.0 ##\r\n- Older change";
  expect(await readNotes(md)).toBe("- Added project picker");
});

test("an empty level-two heading ends the selected release section", async () => {
  const md = "## 2.0.1\n- Added project picker\n##\nUnrelated footer\n### Details";
  expect(await readNotes(md)).toBe("- Added project picker");
});

test("nested headings and hash-like nonheadings remain in notes", async () => {
  const section = "- Added project picker\n### Detail\n##not a heading\n- Tail";
  expect(await readNotes("## 2.0.1 ##\n" + section + "\n## 2.0.0\n- Older")).toBe(section);
  expect(await readNotes("## 2.0.1##\n- Not the version header")).toBe("See changelog");
});

test("HTML comment blocks cannot supply or truncate a Claude version section", async () => {
  const md = ["## 2.0.2", "<!-- Draft note", "## 2.0.1", "Not published", "-->", "## 2.0.1", "- Added actual picker", "  <!-- internal comment", "## 2.0.0", "text -->", "- Added actual shortcut", "## 2.0.0", "Older notes"].join("\n");
  expect(await readNotes(md)).toBe(["- Added actual picker", "  <!-- internal comment", "## 2.0.0", "text -->", "- Added actual shortcut"].join("\n"));
  expect(await readNotes("<!--\n## 2.0.1\nExample\n-->")).toBe("See changelog");
});

test("comment and fence boundaries remain independent", async () => {
  for (const nl of ["\n", "\r\n"]) {
    const section = ["- Added feature", "```md", "<!--", "## Example", "```", "<!-- one line -->", "- Added second feature"].join(nl);
    expect(await readNotes(["<!-- Draft", "```", "-->", "## 2.0.1", section, "## 2.0.0", "Old"].join(nl))).toBe(section);
  }
});
