import { expect, test } from "bun:test";
import { parseCodexAppEntries } from "./sources/codex-app.ts";

const notes = (article: string) => parseCodexAppEntries(
  '<li id="codex-2026-12-29-app" data-codex-topics="codex-app">' +
    "<h3>Codex App 26.1229</h3><article>" + article + "</article></li>",
)[0]?.notes;

test("HTML closing tags with ordinary trailing ASCII whitespace preserve block line breaks", () => {
  const tags = ["p", "h1", "h2", "h4", "h5", "h6", "div", "section", "article", "ul", "ol", "li"];
  const whitespace = ["", " ", "\t", "\r\n", "\f", " \n\t"];
  const mismatches: string[] = [];
  let controls = 0;
  for (const tag of tags) for (const tail of whitespace) {
    const normal = `<${tag}>First feature</${tag}><p>Second feature</p>`;
    const variant = `<${tag}>First feature</${tag}${tail}><p>Second feature</p>`;
    const reference = notes(normal);
    const expected = tag === "li" ? "- - First feature\n- Second feature" : "- First feature\n- Second feature";
    expect(reference).toBe(expected);
    if (notes(variant) !== reference) mismatches.push(`${tag} ${JSON.stringify(tail)}: ${notes(variant)}`);
    controls++;
  }
  console.log("closing-tag whitespace mismatches:", mismatches.length, "/", controls);
  expect(mismatches).toEqual([]);
});

test("block closing whitespace stays distinct from inline and custom tags", () => {
  expect(notes("<p>First<span>second</span >third</p >Fourth")).toBe("- Firstsecondthird\n- Fourth");
  expect(notes("<p>First<p-custom>second</p-custom >third</p >Fourth")).toBe("- Firstsecondthird\n- Fourth");
  expect(notes("<p>First &lt;/p &gt; Second</p >Third")).toBe("- First </p > Second\n- Third");
});
