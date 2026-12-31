import { expect, test } from "bun:test";
import { parseCodexAppEntries } from "./sources/codex-app.ts";

const id = (i: number) => `codex-2026-01-${String(i % 28 + 1).padStart(2, "0")}-${i}`;
const entry = (topics: string, i: number) =>
  `<li id="${id(i)}" data-codex-topics="${topics}"><h3>Codex App 26.908</h3><article><p>Release notes</p></article></li>`;

test("topic membership needs no comma-split arrays", () => {
  const topics = ["codex-cli, codex-app, codex-sdk", "codex-cli, codex-api, codex-sdk"];
  const original = String.prototype.split;
  let splits = 0;
  String.prototype.split = new Proxy(original, {
    apply(target, receiver, args) {
      if (args[0] === "," && topics.includes(String(receiver))) splits++;
      return Reflect.apply(target, receiver, args);
    },
  });
  let result;
  try {
    result = parseCodexAppEntries(Array.from({length:120}, (_, i) => entry(topics[i%2]!, i)).join("\n"));
  } finally { String.prototype.split = original; }
  expect(result).toEqual(Array.from({length:60}, (_, i) => ({
    product:"codex_app", version:id(i*2), displayVersion:"26.908", title:"Codex App",
    notes:"- Release notes", url:`https://developers.openai.com/codex/changelog#${id(i*2)}`,
  })));
  console.log("comma-split arrays:", splits);
  expect(splits).toBe(0);
});

test("topic membership preserves exact token and ECMAScript whitespace semantics", () => {
  const variants = ["codex-app", ", , codex-app, ", "codex-cli,\u00a0codex-app\ufeff", "\t\ncodex-app\r",
    "codex-app,other", "other,codex-app", "codex-app-addon", "my-codex-app", "CODEX-APP",
    "codex-app other", "codex-app\u200b", "codex-\napp", ",,", "other"];
  const expected = variants.flatMap((s,i) => s.split(",").map(t=>t.trim()).includes("codex-app") ? [id(i)] : []);
  expect(parseCodexAppEntries(variants.map(entry).join("")).map(r=>r.version)).toEqual(expected);
});
