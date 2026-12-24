import { expect, test } from "bun:test";
import { decodeHtmlEntities } from "./sources/html-entities.ts";

// HTML numeric-character-reference replacement table in the C1 range.
// Unmapped controls are retained, as are valid Unicode scalars outside the range.
const rendered = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ";
test("all decimal and hexadecimal numeric C1 references match their rendered values", () => {
  for (let point = 0x80; point <= 0x9F; point++) {
    expect(decodeHtmlEntities(`&#${point};`)).toBe(rendered[point - 0x80]);
    expect(decodeHtmlEntities(`&#x${point.toString(16)};`)).toBe(rendered[point - 0x80]);
  }
  expect(decodeHtmlEntities("&#127;|&#160;|&#x20AC;|&amp;#128;|&#0;")).toBe("\u007F|\u00A0|€|&#128;|�");
});
