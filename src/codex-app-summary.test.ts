import { expect, test } from "bun:test";
import { articleToNotes } from "./sources/codex-app.ts";

test("feature summary finds the first nonempty paragraph without visiting the rest", () => {
  const details = Array.from({ length: 128 }, (_, i) => `<p><em>Detail ${i}.</em></p>`).join("");
  const html = `<h3>Editor</h3><p> &nbsp; </p><p><strong>First &amp; useful.</strong></p>${details}`;
  const saved = String.prototype.matchAll;
  let paragraphMatches = 0;
  String.prototype.matchAll = function (pattern: RegExp) {
    const matches = saved.call(this, pattern);
    if (!String(this).startsWith("<p> &nbsp;") || !String(this).includes("Detail 127.")) return matches;
    const next = matches.next.bind(matches);
    matches.next = () => {
      const match = next();
      if (!match.done && match.value[1]?.toLowerCase() === "p") paragraphMatches++;
      return match;
    };
    return matches;
  };
  let notes: string;
  try {
    notes = articleToNotes(html);
  } finally {
    String.prototype.matchAll = saved;
  }
  expect(notes).toBe("- Editor: First & useful.");
  console.log("feature paragraph matches:", paragraphMatches);
  expect(paragraphMatches).toBe(2);
});

test("empty feature paragraphs still fall back to prose; fix sections retain all items", () => {
  expect(articleToNotes("<h3>Editor</h3><p>&nbsp;</p><div>Fallback.</div><h3>Bug fixes</h3><ul><li>One.</li><li>Two.</li></ul>"))
    .toBe("- Editor: Fallback.\n## Bug Fixes\n- Fixed One.\n- Fixed Two.");
});

test("Codex App notes preserve literal entity examples after one decoding pass", () => {
  expect(articleToNotes("<h3>Editor</h3><p>Use &amp;lt;tag&amp;gt;, &amp;#39;, &amp;#x41;, &lt;b&gt;, &#39;, &#x41; and &quot;text&quot;.</p>"))
    .toBe("- Editor: Use &lt;tag&gt;, &#39;, &#x41;, <b>, ', A and \"text\".");
});

test("Codex App notes preserve valid supplementary characters and replace invalid numeric references", () => {
  expect(articleToNotes("<h3>Editor</h3><p>Valid &#x1F680; &#128640;; invalid &#0; &#xD800; &#1114112; &#x110000;.</p>"))
    .toBe("- Editor: Valid 🚀 🚀; invalid � � � �.");
});

test("feature summary preserves visible prose when ordinary tooltip text contains greater-than", () => {
  const article = '<h3>Search</h3><p title="Count > 10">Find <a title="Results > 10" href="/docs">more results</a>.</p>';
  expect(articleToNotes(article)).toBe("- Search: Find more results.");
});

test("plain fallback preserves visible link text, whitespace, and decoded angles", () => {
  expect(articleToNotes("<p>Use <a title='Score > 10'>search</a> &lt; 20.</p>")).toBe("- Use search < 20.");
});

test("quoted greater-than in section headings and fix list item attributes stays invisible", () => {
  expect(articleToNotes('<h3 title="Search > 10">Search</h3><p>More results.</p><h3>Bug fixes</h3><ul><li title="Count > 20">Retain results.</li></ul>'))
    .toBe("- Search: More results.\n## Bug Fixes\n- Fixed Retain results.");
});

test("Codex App notes render legacy HTML numeric punctuation without losing words", () => {
  expect(articleToNotes("<h3>Editor</h3><p>It&#146;s new&#133; or &#x99;.</p>"))
    .toBe("- Editor: It’s new… or ™.");
});
