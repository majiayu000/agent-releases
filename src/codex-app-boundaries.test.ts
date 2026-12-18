import { expect, test } from "bun:test";
import { parseCodexAppEntries } from "./sources/codex-app.ts";

const entry = (day: string, content: string) =>
  `<li id="codex-2026-09-${day}-app" data-codex-topics="codex-app">` +
  `<h3>Codex app 26.9${day}</h3><article>${content}</article></li>`;

test("Unicode text before a list boundary does not hide the next App entry", () => {
  const html = entry("12", "<p>İstanbul time zone</p>") + entry("11", "<p>Earlier change</p>");
  expect(parseCodexAppEntries(html).map(r => r.notes)).toEqual([
    "- İstanbul time zone", "- Earlier change",
  ]);
});

test("link metadata is not a list item, but nested mixed-case items are", () => {
  const html = entry("12", '<link itemprop="url" href="/docs"><ul><LI>Added command</LI></ul><p>More details</p>');
  expect(parseCodexAppEntries(html)[0]?.notes).toContain("More details");
});

test("a missing App closing tag still fails after nested list items", () => {
  expect(() => parseCodexAppEntries(entry("12", "<ul><LI>Added command</LI></ul>").slice(0, -5)))
    .toThrow("unclosed li");
});
