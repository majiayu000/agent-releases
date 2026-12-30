import { expect, test } from "bun:test";
import { fetchCodexSince, fetchLatestCodex } from "./sources/codex.ts";

const row = (i: number, body: string | null = `  Editor update ${i} \n`) => ({
  tag_name: `rust-v1.2.${i}`, name: null, body,
  html_url: `https://example.invalid/${i}`,
});

async function withRows<T>(rows: ReturnType<typeof row>[], run: () => Promise<T>): Promise<T> {
  const fetch = globalThis.fetch;
  globalThis.fetch = (async (_input: RequestInfo | URL) => ({ ok: true, status: 200, json: async () => rows })) as typeof fetch;
  try { return await run(); } finally { globalThis.fetch = fetch; }
}

test("trim each Codex release body once while preserving complete ordered records", async () => {
  const rows = Array.from({ length: 30 }, (_, i) => row(29 - i));
  const original = String.prototype.trim;
  let count = 0;
  String.prototype.trim = function () {
    if (String(this).startsWith("  Editor update ")) count++;
    return original.call(this);
  };
  try {
    const actual = await withRows(rows, () => fetchCodexSince("rust-v1.2.0"));
    expect(actual).toEqual(Array.from({ length: 29 }, (_, j) => {
      const i = j + 1;
      return { product: "codex", version: `rust-v1.2.${i}`, displayVersion: `1.2.${i}`, title: `Codex rust-v1.2.${i}`, notes: `Editor update ${i}`, url: `https://example.invalid/${i}` };
    }));
  } finally { String.prototype.trim = original; }
  console.log("release body trim calls:", count);
  expect(count).toBe(29);
});

test("seed and history reject empty or missing notes and preserve internal whitespace", async () => {
  await withRows([row(2, " \n alpha  beta \t"), row(1)], async () => {
    expect((await fetchLatestCodex())?.notes).toBe("alpha  beta");
    expect((await fetchCodexSince("rust-v1.2.1"))[0]?.notes).toBe("alpha  beta");
  });
  for (const body of [null, "", " \t\n"]) {
    await withRows([row(2, body), row(1)], async () => {
      await expect(fetchLatestCodex()).rejects.toThrow("Missing Codex release notes: rust-v1.2.2");
      await expect(fetchCodexSince("rust-v1.2.1")).rejects.toThrow("Missing Codex release notes: rust-v1.2.2");
    });
  }
});
