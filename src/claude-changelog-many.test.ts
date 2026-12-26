import { expect, test } from "bun:test";
import { fetchClaudeSince, fetchLatestClaude } from "./sources/claude.ts";

function release(patch: number, body: string | null = "Short API note") {
  return {
    tag_name: `v2.0.${patch}`, name: `Claude Code 2.0.${patch}`, body,
    html_url: `https://example.invalid/releases/${patch}`,
  };
}

async function withChangelog(rows: ReturnType<typeof release>[], md: string, fn: () => Promise<void>) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.host === "raw.githubusercontent.com") return new Response(md);
    if (url.host !== "api.github.com") throw new Error("unexpected request");
    const page = Number(url.searchParams.get("page"));
    return Response.json(rows.slice((page - 1) * 30, page * 30));
  }) as typeof fetch;
  try { await fn(); } finally { globalThis.fetch = original; }
}

test("multiple short Claude bodies share a single changelog heading walk", async () => {
  const rows = Array.from({ length: 181 }, (_, i) => release(180 - i));
  const changelog = Array.from({ length: 210 }, (_, i) =>
    `## 2.0.${210 - i}\r\n- Real note ${210 - i}\r\n\`\`\`md\r\n## 2.0.1\r\nExample\r\n\`\`\`\r\n`
  ).join("\r\n");
  const original = RegExp.prototype.exec;
  let markers = 0;
  // Count actual examined matches of the existing changelog boundary walk,
  // rather than timing a shared CI runner.
  RegExp.prototype.exec = function(input) {
    const result = original.call(this, input);
    if (input === changelog && this.source.includes("<!--") && result) markers++;
    return result;
  };
  try {
    await withChangelog(rows, changelog, async () => {
      const releases = await fetchClaudeSince("2.0.0");
      expect(releases).toHaveLength(180);
      expect(releases.map(r => r.notes)).toEqual(Array.from({ length: 180 }, (_, i) =>
        `- Real note ${i + 1}\r\n\`\`\`md\r\n## 2.0.1\r\nExample\r\n\`\`\``));
    });
  } finally { RegExp.prototype.exec = original; }
  expect(markers).toBeGreaterThan(0);
  expect(markers).toBeLessThanOrEqual(210 * 4);
});

test("batched fallback preserves first duplicate, empty section, missing tag, long API and seed behavior", async () => {
  const long = "A long authoritative API description that must not be replaced by a changelog section.";
  const rows = [release(6, long), release(5), release(4), release(3), release(2), release(1), release(0)];
  const md = [
    "## 2.0.6", "Changed source text",
    "## 2.0.5", "<!--", "## 2.0.4", "-->", "- Five", "## 2.0.5", "Duplicate five",
    "## 2.0.4", "", "## 2.0.4", "Duplicate four",
    "## 2.0.2", "- Two", "## 2.0.1", "- One", "## 2.0.0", "- Old",
  ].join("\n");
  await withChangelog(rows, md, async () => {
    expect((await fetchClaudeSince("2.0.0")).map(r => r.notes)).toEqual([
      "- One", "- Two", "Short API note", "Short API note", "<!--\n## 2.0.4\n-->\n- Five", long,
    ]);
    expect((await fetchLatestClaude())?.notes).toBe(long);
  });
});
