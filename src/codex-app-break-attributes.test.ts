import { expect, test } from "bun:test";
import { parseCodexAppEntries } from "./sources/codex-app.ts";

const notes = (article: string) => parseCodexAppEntries(
  '<li id="codex-2026-12-28-app" data-codex-topics="codex-app">' +
    "<h3>Codex App 26.1228</h3><article>" + article + "</article></li>",
)[0]?.notes;

test("App prose honors line breaks with ordinary HTML attributes", () => {
  const variants = [
    '<br class="desktop"/>',
    "<BR class=compact>",
    "<br title='Line > one'>",
    '<br aria-hidden="true">',
    "<br\nclass='line'>",
    "<br />",
    "<br>",
    "<br/>",
  ];
  const mismatches: string[] = [];
  for (const br of variants) {
    const actual = notes(`<p>First feature${br}Second feature</p>`);
    if (actual !== "- First feature\n- Second feature") mismatches.push(br + ": " + actual);
  }
  console.log("line-break mismatches:", mismatches.length, "/", variants.length);
  expect(mismatches).toEqual([]);
});

test("attributed breaks survive feature and bug-fix sections", () => {
  const br = '<br class="mobile" title="One > two">';
  expect(notes(`<h3>Editor</h3><p>First${br}Second</p><h3>Bug fixes</h3><ul><li>Fixed third${br}fourth</li></ul>`))
    .toBe("- Editor: First\nSecond\n## Bug Fixes\n- Fixed third\nfourth");
});

test("longer tag names and quoted break-shaped metadata do not cause line breaks", () => {
  const controls = [
    '<p>First<bravo>second</bravo></p>',
    '<p>First<br-custom>second</br-custom></p>',
    '<p>First<span data-example="<br class=line>">second</span></p>',
    '<p>First<span title="Text > one">second</span></p>',
  ];
  for (const article of controls) expect(notes(article)).toBe("- Firstsecond");
  expect(notes("<p>First &lt;br&gt; second</p>")).toBe("- First <br> second");
});
