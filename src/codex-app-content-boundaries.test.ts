import { expect, test } from "bun:test";
import { articleToNotes, parseCodexAppEntries } from "./sources/codex-app.ts";

const entry = (article: string) =>
  '<li id="codex-2026-09-12-app" data-codex-topics="codex-app"><h3>Codex App 26.912</h3><article>' + article + '</article></li>';

test("feature summary ignores paragraph-shaped quoted metadata", () => {
  const article = '<h3>Editor</h3><div title="<p>Fake summary</p>">Decoration</div><p>Real summary.</p><p>More.</p>';
  expect(articleToNotes(article)).toBe("- Editor: Real summary.");
  expect(parseCodexAppEntries(entry(article))[0]?.notes).toBe("- Editor: Real summary.");
});

test("quoted closing paragraph text does not end the actual summary", () => {
  const article = '<h3>Search</h3><P>Use <span title="Example </p>">search</span> here.</P>';
  expect(articleToNotes(article)).toBe("- Search: Use search here.");
});

test("fix list ignores fake list items and quoted closing tags", () => {
  const article = "<h3>Bug fixes</h3><div title='<li>Fake bug</li>'>Decoration</div>" +
    '<ul><LI>Keep <span title="Example </li>">results</span> visible.</LI><li>Other fix.</li></ul>';
  const expected = "## Bug Fixes\n- Fixed Keep results visible.\n- Fixed Other fix.";
  expect(articleToNotes(article)).toBe(expected);
  expect(parseCodexAppEntries(entry(article))[0]?.notes).toBe(expected);
});
