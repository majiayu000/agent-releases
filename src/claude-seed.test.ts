import { expect, test } from "bun:test";
import { fetchClaudeSince, fetchLatestClaude } from "./sources/claude.ts";

const stable = (version: string) => ({
  tag_name: `v${version}`,
  name: `Claude Code ${version}`,
  body: "- Added a project picker for existing workspaces",
  html_url: `https://example.invalid/releases/${version}`,
});

const fullUnstablePage = Array.from({ length: 30 }, (_, index) => {
  const release = stable(`2.1.${100 - index}`);
  if (index % 3 === 0) return { ...release, draft: true };
  if (index % 3 === 1) return { ...release, prerelease: true };
  return { ...release, tag_name: release.tag_name + "-preview" };
});

async function withPages(
  pages: ReturnType<typeof stable>[][],
  check: (requests: number[]) => Promise<void>,
) {
  const original = globalThis.fetch;
  const requests: number[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    const page = Number(url.searchParams.get("page"));
    requests.push(page);
    if (!pages[page - 1]) throw new Error(`Unexpected request: ${url}`);
    return Response.json(pages[page - 1]);
  }) as typeof fetch;
  try {
    await check(requests);
  } finally {
    globalThis.fetch = original;
  }
}

test("Claude seed finds the first stable release after a full unstable page", async () => {
  await withPages([fullUnstablePage, [stable("2.1.70"), stable("2.1.69")]], async (requests) => {
    expect((await fetchLatestClaude())?.version).toBe("2.1.70");
    expect(requests).toEqual([1, 2]);
  });
});

test("Claude seed stops at the first stable release on page one", async () => {
  await withPages([[...fullUnstablePage.slice(0, 28), stable("2.1.72"), stable("2.1.71")]], async (requests) => {
    expect((await fetchLatestClaude())?.version).toBe("2.1.72");
    expect(requests).toEqual([1]);
  });
});

test("Claude seed stops at a short page without a stable release", async () => {
  await withPages([fullUnstablePage.slice(0, 10)], async (requests) => {
    await expect(fetchLatestClaude()).rejects.toThrow("Claude API returned no stable releases");
    expect(requests).toEqual([1]);
  });
});

test("Claude seed limits a walk with no stable release to ten full pages", async () => {
  await withPages(Array.from({ length: 10 }, () => fullUnstablePage), async (requests) => {
    await expect(fetchLatestClaude()).rejects.toThrow("Claude API returned no stable releases");
    expect(requests).toEqual(Array.from({ length: 10 }, (_, index) => index + 1));
  });
});

test("Claude cursor walks full pages and returns only newer stable releases oldest first", async () => {
  const pageOne = [stable("2.1.72"), ...fullUnstablePage.slice(0, 29)];
  const pageTwo = [stable("2.1.71"), stable("2.1.70"), stable("2.1.69")];
  await withPages([pageOne, pageTwo], async (requests) => {
    expect((await fetchClaudeSince("2.1.70")).map((r) => r.version))
      .toEqual(["2.1.71", "2.1.72"]);
    expect(requests).toEqual([1, 2]);
  });
});
