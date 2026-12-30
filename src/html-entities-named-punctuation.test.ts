import { expect, test } from "bun:test";
import { articleToNotes } from "./sources/codex-app.ts";
import { parseVersionBlocks } from "./sources/grok-build.ts";
import { decodeHtmlEntities } from "./sources/html-entities.ts";

const body = "It&apos;s ready &mdash; &ldquo;Search&rdquo;&hellip; range 1&ndash;3. &lsquo;Today&rsquo;.";

test("Codex App changelog prose renders named quotes and dashes", () => {
  expect(articleToNotes("<h3>Editor</h3><p>" + body + "</p>"))
    .toBe("- Editor: It's ready — “Search”… range 1–3. ‘Today’.");
});

test("Grok changelog prose renders named quotes and dashes", () => {
  const html = "<h2>Grok Build 1.2.3</h2><ul><li>" + body + "</li></ul>";
  expect(parseVersionBlocks(html)[0]?.notes)
    .toBe("## Grok Build 1.2.3\n- It's ready — “Search”… range 1–3. ‘Today’.");
});

test("named typographic references render exactly like equivalent numeric references", () => {
  expect(decodeHtmlEntities("&apos;|&lsquo;|&rsquo;|&ldquo;|&rdquo;|&ndash;|&mdash;|&hellip;"))
    .toBe(decodeHtmlEntities("&#39;|&#8216;|&#8217;|&#8220;|&#8221;|&#8211;|&#8212;|&#8230;"));
});

test("escaped and unfamiliar reference spellings remain literal after one pass", () => {
  expect(decodeHtmlEntities("&amp;apos; &amp;mdash; &Unknown; &apos &aposX; &amp;#39;"))
    .toBe("&apos; &mdash; &Unknown; &apos &aposX; &#39;");
});
