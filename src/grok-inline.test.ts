import { expect, test } from "bun:test";
import { parseVersionBlocks } from "./sources/grok-build.ts";

function notes(content: string) {
  return parseVersionBlocks("<h2>Grok Build 1.2.3</h2>" + content)[0]?.notes;
}

test("inline markup does not split a Grok command, option value or punctuation", () => {
  expect(notes("<ul><li>Use /<code>review</code> with <code>--mode</code>=<b>fast</b>.</li></ul>"))
    .toBe("## Grok Build 1.2.3\n- Use /review with --mode=fast.");
});

test("adjacent inline tokens in headings and notes keep authored spacing", () => {
  expect(notes('<h3><em>内联</em>命令</h3><ul><li>使用<a href="/docs">帮助</a>，或按<kbd>⌘</kbd><kbd>K</kbd></li></ul>'))
    .toBe("## Grok Build 1.2.3\n### 内联命令\n- 使用帮助，或按⌘K");
});

test("block elements, explicit spaces and line breaks still separate text", () => {
  expect(notes("<ul><li><p>Use <code>one</code> or <code>two</code></p><p>Next<br />step</p></li></ul>"))
    .toBe("## Grok Build 1.2.3\n- Use one or two Next step");
});

test("custom elements still separate words and quoted angle brackets stay inside tags", () => {
  expect(notes('<ul><li>Part<a-page>two</a-page>of <a title="a > b">three</a>.</li></ul>'))
    .toBe("## Grok Build 1.2.3\n- Part two of three.");
});

test("Grok notes decode one HTML entity layer without changing literal examples", () => {
  expect(notes("<ul><li>Use <code>&amp;lt;item&amp;gt;</code> &amp; compare &lt;item&gt; to &quot;name&quot;.</li></ul>"))
    .toBe('## Grok Build 1.2.3\n- Use &lt;item&gt; & compare <item> to "name".');
});

test("Grok notes render HTML numeric references and nonbreaking spaces like the browser", () => {
  expect(notes("<h3>What&#x27;s new</h3><ul><li>Can&#39;t lose &nbsp; spacing &#x1F680; &#128640;.</li></ul>"))
    .toBe("## Grok Build 1.2.3\n### What's new\n- Can't lose spacing 🚀 🚀.");
});

test("Grok notes preserve escaped numeric examples and replace invalid scalar references", () => {
  expect(notes("<ul><li>Literal &amp;#39; &amp;#x41;, valid &#x41;, invalid &#0; &#xD800; &#1114112;.</li></ul>"))
    .toBe("## Grok Build 1.2.3\n- Literal &#39; &#x41;, valid A, invalid � � �.");
});

test("Grok notes map legacy numeric HTML references to rendered punctuation", () => {
  expect(notes("<ul><li>Price &#128;10; &#x93;review&#x94;&#151;ready. Literal &amp;#128;.</li></ul>"))
    .toBe("## Grok Build 1.2.3\n- Price €10; “review”—ready. Literal &#128;.");
});
