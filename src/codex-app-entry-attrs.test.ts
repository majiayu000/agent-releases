import { expect, test } from "bun:test";
import { parseCodexAppEntries } from "./sources/codex-app.ts";

const body = '<h3>Codex App 26.908</h3><article><p>Release notes</p></article>';
test("one token walk for both release entry attributes", () => {
  const attrs = Array.from({ length: 120 }, (_, i) =>
    ` class="entry" data-row="${i}" id="codex-2026-${String(Math.floor(i / 28) + 1).padStart(2, "0")}-${String(i % 28 + 1).padStart(2, "0")}-app" data-codex-topics="codex-cli, codex-app"`);
  const inputs = new Set(attrs);
  const original = String.prototype.matchAll;
  let scans = 0;
  String.prototype.matchAll = function (this: string, pattern: RegExp) {
    if (inputs.has(String(this))) scans++;
    return original.call(this, pattern);
  };
  let releases;
  try {
    releases = parseCodexAppEntries(attrs.map(a => `<li${a}>${body}</li>`).join("\n"));
  } finally { String.prototype.matchAll = original; }
  expect(releases).toEqual(attrs.map(a => {
    const id = a.match(/id="([^"]+)"/)![1];
    return {product:"codex_app", version:id, displayVersion:"26.908", title:"Codex App", notes:"- Release notes", url:`https://developers.openai.com/codex/changelog#${id}`};
  }));
  console.log("entry attribute walks:", scans);
  expect(scans).toBe(attrs.length);
});

test("first attribute occurrence, alternate order, and case remain unchanged", () => {
  const li = (attrs: string) => `<li ${attrs}>${body}</li>`;
  const good = li("DATA-CODEX-TOPICS='codex-app' ID=codex-2026-12-01-app id=ignored");
  const unknown = li("id=codex-2026-12-02-app data-codex-topics=codex-cli data-codex-topics=codex-app");
  const bareId = li("id id=codex-2026-12-03-app data-codex-topics=codex-app");
  const bareTopics = li("id=codex-2026-12-04-app data-codex-topics data-codex-topics=codex-app");
  expect(parseCodexAppEntries(good+unknown+bareId+bareTopics).map(r=>r.version)).toEqual(["codex-2026-12-01-app"]);
});
