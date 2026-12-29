import { expect, test } from "bun:test";
import { summarizeRequests } from "./summarize.ts";

test("summarizes ordinary string content without temporary block mapping", () => {
  const messages = Array.from({ length: 1024 }, (_, i) => ({role: "user", content: i % 2 ? [{type: "text", text: "synthetic note"}] : "synthetic note"}));
  const request = {isMain: true, beta: "", body: {system: "synthetic note", tools: [], messages}};
  const old = Array.prototype.map;
  let maps = 0;
  Array.prototype.map = function (...args: unknown[]) {
    if (this.length === 1 && this[0]?.text === "synthetic note") maps++;
    return Reflect.apply(old, this, args);
  };
  let summary;
  try { summary = summarizeRequests([request]); }
  finally { Array.prototype.map = old; }
  expect(summary.systemChars).toBe(14);
  expect(summary.firstMessagesChars).toBe(1024 * 14);
  expect(summary.results).toEqual({});
  console.log("temporary blocks mapped:", maps);
  expect(maps).toBe(0);
});

test("preserves empty, Unicode and multiline strings and array block content", () => {
  const texts = ["", "笔记😀", "line one\nline two", "\ud800", "  "];
  const stringMessages = texts.map(content => ({role: "user", content}));
  const blockMessages = texts.map(text => ({role: "user", content: [{type: "text", text}]}));
  const request = (messages: unknown[], system: unknown) => ({isMain:true, beta:"", body:{system, tools: [], messages}});
  for (const text of texts) {
    const result = (content: unknown) => ({role: "user",content:[{type:"tool_result",tool_use_id:"synthetic",content}]});
    const left = summarizeRequests([request(stringMessages, text), request([...stringMessages, result(text)], text)]);
    const right = summarizeRequests([request(blockMessages, [{type:"text",text}]), request([...blockMessages, result([{type:"text",text}])], [{type:"text",text}])]);
    expect(left).toEqual(right);
    const multi = summarizeRequests([request(blockMessages, [{type:"text",text}, {type:"text",text:""}]), request([...blockMessages, result([{type:"text",text}, {type:"text",text:""}])], [{type:"text",text}])]);
    expect(left).toEqual(multi);
  }
});
