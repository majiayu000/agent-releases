import { expect, test } from "bun:test";
import { parseCodexAppEntries } from "./sources/codex-app.ts";

function entry(day: string, article: string) {
  return `<li id="codex-2026-10-${day}-app" data-codex-topics="codex-app">
    <h3>Codex App 26.1001</h3><article>${article}</article></li>`;
}

test("Codex App fallback notes reuse normalized lines without splitting the joined text", () => {
  const lines = Array.from({ length: 512 }, (_, i) => `Detail & example ${i}`);
  const body = lines.map(line => `<div>  ${line.replace("&", "&amp;")} </div>\r\n`).join("");
  const page = entry("01", body) + entry("02", `<h3>Editor</h3><p>&nbsp;</p>${body}`);
  const normalized = lines.join("\n");
  const split = String.prototype.split;
  let resplits = 0;
  let releases;
  try {
    String.prototype.split = new Proxy(split, {
      apply(target, receiver, args) {
        if (args[0] === "\n" && String(receiver) === normalized) resplits++;
        return Reflect.apply(target, receiver, args);
      },
    });
    releases = parseCodexAppEntries(page);
  } finally {
    String.prototype.split = split;
  }
  expect(releases.map(r => r.notes)).toEqual([
    lines.map(line => `- ${line}`).join("\n"),
    `- Editor: ${lines[0]}`,
  ]);
  console.log("normalized fallback re-splits:", resplits);
  expect(resplits).toBe(0);
});

test("empty lines, multi-line paragraphs and empty releases keep their fallback semantics", () => {
  const notes = "<h3>First</h3><div>&nbsp;</div><h3>Next</h3><p>A<br>B</p><div>C</div>";
  expect(parseCodexAppEntries(entry("03", notes))[0]!.notes).toBe("- First\n- Next: A\nB");
  expect(() => parseCodexAppEntries(entry("04", "<div> &nbsp; </div>"))).toThrow("empty notes");
});
