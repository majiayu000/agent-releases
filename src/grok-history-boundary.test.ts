import { expect, test } from "bun:test";
import { fetchGrokBuildSince } from "./sources/grok-build.ts";

async function withMock<T>(versions: number[], action: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = (async (_input: RequestInfo | URL) => new Response(versions.map(n =>
    `<h2>Grok Build 1.0.${n}</h2><ul><li>Release note ${n}</li></ul>`
  ).join("\n"))) as typeof fetch;
  try { return await action(); } finally { globalThis.fetch = original; }
}

test("Grok history compares boundary once per parsed release", async () => {
  const versions = Array.from({length: 64}, (_, i) => 63 - i);
  const old = String.prototype.match;
  let scans = 0;
  String.prototype.match = function (this: string, ...args: unknown[]) {
    if (String(this) === "1.0.31" && String(args[0]) === "/[0-9]+/g") scans++;
    return Reflect.apply(old, this, args);
  } as typeof String.prototype.match;
  try {
    const result = await withMock(versions, () => fetchGrokBuildSince("1.0.31"));
    expect(result).toEqual(Array.from({length:32}, (_,i) => {
      const n = i + 32, version = `1.0.${n}`;
      return { product:"grok_build", version, displayVersion:version, title:`Grok Build ${version}`,
        notes:`## Grok Build ${version}\n- Release note ${n}`, url:"https://x.ai/build/changelog" };
    }));
  } finally { String.prototype.match = old; }
  console.log("boundary scans", scans);
  expect(scans).toBe(65);
});

test("Grok history nonmonotonic order, seed and missing boundary retain semantics", async () => {
  await withMock([9, 5, 8, 4], async () => {
    expect((await fetchGrokBuildSince("1.0.5")).map(r => r.version)).toEqual(["1.0.8", "1.0.9"]);
    expect(await fetchGrokBuildSince("1.0.10")).toEqual([]);
    expect((await fetchGrokBuildSince(null)).map(r => r.version)).toEqual(["1.0.9"]);
    await expect(fetchGrokBuildSince("1.0.0")).rejects.toThrow("history does not reach");
  });
});
