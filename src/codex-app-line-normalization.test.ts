import { expect, test } from "bun:test";
import { articleToNotes } from "./sources/codex-app.ts";

test("large fallback notes normalize lines without retaining intermediate arrays", () => {
  const count = 1024;
  const html = Array.from({length:count}, (_,i) =>
    `<p>  Feature ${i}  &amp;  detail </p>\r\n<p> </p>`).join("");
  const expected = Array.from({length:count},(_,i)=>`- Feature ${i} & detail`).join("\n");
  let maps = 0, filters = 0;
  const map = Array.prototype.map;
  const filter = Array.prototype.filter;
  let actual: string;
  try {
    Array.prototype.map = function(this: unknown[], ...args: any[]) {
      if (this.length >= count && typeof this[0] === "string") maps++;
      return Reflect.apply(map, this, args);
    } as typeof map;
    Array.prototype.filter = function(this: unknown[], ...args: any[]) {
      if (this.length >= count && typeof this[0] === "string") filters++;
      return Reflect.apply(filter, this, args);
    } as typeof filter;
    actual = articleToNotes(html);
  } finally {
    Array.prototype.map = map;
    Array.prototype.filter = filter;
  }
  expect(actual).toBe(expected);
  console.log(`large intermediate normalization arrays: map=${maps} filter=${filters}`);
  expect(maps + filters).toBe(0);
});
