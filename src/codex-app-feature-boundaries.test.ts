import { expect, test } from "bun:test";
import { articleToNotes, parseCodexAppEntries } from "./sources/codex-app.ts";

const entry = (article: string) =>
  '<li id="codex-2026-09-12-app" data-codex-topics="codex-app"><h3>Codex App 26.912</h3><article>' + article + '</article></li>';

test("quoted heading-shaped metadata does not supply release sections", () => {
  const article = '<div title="<h3>Fake feature</h3>"></div><h3>Editor</h3><p>Real feature.</p>';
  expect(articleToNotes(article)).toBe("- Editor: Real feature.");
  expect(parseCodexAppEntries(entry(article))[0]?.notes).toBe("- Editor: Real feature.");
});

test("quoted opening h3 text cannot terminate the real feature body", () => {
  const article = '<h3>Editor</h3><p title="Tutorial <h3> example">Real feature.</p>' +
    '<h3>Bug fixes</h3><ul><li>Retain results.</li></ul>';
  expect(articleToNotes(article)).toBe("- Editor: Real feature.\n## Bug Fixes\n- Fixed Retain results.");
});

test("quoted closing heading text cannot truncate a real feature title", () => {
  const article = '<H3>Editor <span title="Example </h3>">search</span></H3><p>Feature.</p>';
  expect(articleToNotes(article)).toBe("- Editor search: Feature.");
});

test("a fake heading in unsectioned article metadata stays invisible", () => {
  expect(articleToNotes("<p title='<h3>Fake</h3>'>One.</p><p>Two.</p>"))
    .toBe("- One.\n- Two.");
});
