import { expect, test } from "bun:test";
import { fetchLatestCodex } from "./sources/codex.ts";

test("Codex seed searches past a full page without stable Rust releases", async () => {
  const original = globalThis.fetch;
  const pages: string[] = [];
  const row = (tag_name: string, prerelease = false) => ({
    tag_name, prerelease, body: "Synthetic release notes",
    name: null, html_url: "https://example.invalid/release",
  });
  globalThis.fetch = (async (url: RequestInfo | URL) => {
    const page = new URL(String(url)).searchParams.get("page") ?? "";
    pages.push(page);
    return Response.json(page === "1"
      ? Array.from({ length: 30 }, (_, i) => row(`rust-v1.2.${i}`, true))
      : [row("rust-v1.1.1"), row("rust-v1.1.0")]);
  }) as unknown as typeof fetch;
  try {
    expect((await fetchLatestCodex())?.version).toBe("rust-v1.1.1");
    expect(pages).toEqual(["1", "2"]);
  } finally {
    globalThis.fetch = original;
  }
});
