import { expect, test } from "bun:test";
import { fetchCodexSince, fetchLatestCodex } from "./sources/codex.ts";

test("Codex history decides stable membership once per fetched row", async () => {
  const oldFetch = globalThis.fetch;
  let scans = 0;
  const row = (tag_name: string, prerelease = false) => ({
    tag_name, prerelease,
    get draft() { scans++; return false; },
    body: "Synthetic release", name: null, html_url: "https://example.invalid",
  });
  const rows = [row("rust-v1.2.3"), row("rust-v1.2.4", true), row("rust-v1.2.1"), row("rust-v1.2.2"), row("v1.2.5")];
  globalThis.fetch = (async () => ({ ok: true, status: 200, json: async () => rows })) as unknown as typeof fetch;
  try {
    expect((await fetchCodexSince("rust-v1.2.1")).map(x => x.version)).toEqual(["rust-v1.2.2", "rust-v1.2.3"]);
    expect(scans).toBe(rows.length);
    expect((await fetchLatestCodex())?.version).toBe("rust-v1.2.3");
  } finally {
    globalThis.fetch = oldFetch;
  }
});
