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

test("App entry IDs and topics use real attributes, not similarly named attributes or quoted prose", () => {
  const valid = '<li data-id="other" title=\'id="other" data-codex-topics="other"\' id="codex-2026-09-12-app" data-codex-topics="codex-app">' +
    '<h3>Codex app 26.912</h3><article>Real release notes</article></li>';
  const unrelated = '<li data-id="codex-2026-09-11-app" data-data-codex-topics="codex-app">' +
    '<h3>Not a release</h3><article>Metadata only</article></li>';
  expect(parseCodexAppEntries(valid + unrelated).map(r => [r.version, r.notes])).toEqual([
    ["codex-2026-09-12-app", "- Real release notes"],
  ]);
});

test("valid HTML quoting and greater-than in entry metadata do not hide release entries", () => {
  const html = '<li title="A > B" id=\'codex-2026-09-12-app\' data-codex-topics=\'codex-cli, codex-app\'>' +
    '<h3>Codex app 26.912</h3><article>Real release notes</article></li>' + entry("11", "Earlier notes");
  expect(parseCodexAppEntries(html).map(r => r.version)).toEqual([
    "codex-2026-09-12-app", "codex-2026-09-11-app",
  ]);
});

test("quoted greater-than in entry title and article tags stays invisible", () => {
  const html = '<li id="codex-2026-09-12-app" data-codex-topics="codex-app"><h3 title="Build > 10">Codex App 26.912</h3><article title="Notes > 10">Visible notes.</article></li>';
  expect(parseCodexAppEntries(html).map(r => [r.title, r.displayVersion, r.notes])).toEqual([["Codex App", "26.912", "- Visible notes."]]);
});

test("list-shaped text inside quoted metadata does not close an App entry", () => {
  const html = entry("12", `<p>First feature</p><p title='Example </li> and <li>'>Details</p><p>Last feature</p>`) +
    entry("11", "<p>Earlier change</p>");
  expect(parseCodexAppEntries(html).map(r => [r.version, r.notes])).toEqual([
    ["codex-2026-09-12-app", "- First feature\n- Details\n- Last feature"],
    ["codex-2026-09-11-app", "- Earlier change"],
  ]);
});

test("a quoted opening list tag cannot increase depth", () => {
  const html = entry("12", '<p title="Example <li>">Real feature</p>') + entry("11", "Earlier change");
  expect(parseCodexAppEntries(html).map(r => r.notes)).toEqual(["- Real feature", "- Earlier change"]);
});

test("list-shaped metadata cannot masquerade as an App entry", () => {
  const decorative = `<div title='<li id="codex-2026-09-13-app" data-codex-topics="codex-app">Fake release</li>'>Unrelated</div>`;
  const html = decorative + entry("12", "<p>Real release</p>");
  expect(parseCodexAppEntries(html).map(r => [r.version, r.notes])).toEqual([
    ["codex-2026-09-12-app", "- Real release"],
  ]);
});

test("a quote containing a closing list tag cannot rescue an actually unclosed entry", () => {
  expect(() => parseCodexAppEntries(entry("12", '<p title="Example </li>">Real feature</p>').slice(0, -5))).toThrow("unclosed li");
});
