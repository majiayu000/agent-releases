import { expect, test } from "bun:test";
import { parseCodexAppEntries } from "./sources/codex-app.ts";

const entry = (inner: string) =>
  '<li id="codex-2026-09-12-app" data-codex-topics="codex-app">' + inner + '</li>';

test("markup-shaped metadata cannot supply the App title or article", () => {
  const html = entry(
    '<div title="<h3>Fake title 99.999</h3><article>Fake notes</article>">Decoration</div>' +
    '<h3>Codex App 26.912</h3><article><p>Real notes</p></article>',
  );
  expect(parseCodexAppEntries(html).map(r => [r.title, r.displayVersion, r.notes]))
    .toEqual([["Codex App", "26.912", "- Real notes"]]);
});

test("a quoted closing tag cannot truncate title or article content", () => {
  const html = entry(
    '<h3>Codex <span title="Example </h3>">App</span> 26.912</h3>' +
    '<article><p title="Example </article>">First feature</p><p>Last feature</p></article>',
  );
  expect(parseCodexAppEntries(html).map(r => [r.title, r.displayVersion, r.notes]))
    .toEqual([["Codex App", "26.912", "- First feature\n- Last feature"]]);
});

test("actual mixed-case boundaries and unadorned content remain supported", () => {
  expect(parseCodexAppEntries(entry('<H3>Codex App 26.912</H3><ARTICLE>Visible notes</ARTICLE>'))
    .map(r => [r.title, r.displayVersion, r.notes]))
    .toEqual([["Codex App", "26.912", "- Visible notes"]]);
});
