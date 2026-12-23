/**
 * A stand-in for the Messages API on 127.0.0.1. It replays the fixed calls in
 * plan.ts and writes down what the client sent. No model is involved.
 */
import { appendFileSync } from "node:fs";
import { SUITES, estimateTokens, type PlannedCall } from "./plan.ts";

const [port, suite, out] = [Number(process.argv[2]), process.argv[3]!, process.argv[4]!];
const calls = SUITES[suite];
if (!calls) throw new Error(`unknown suite: ${suite}`);

const event = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;

function stream(call: PlannedCall | undefined, n: number): string {
  const block = call
    ? { type: "tool_use", id: call.id, name: call.tool, input: {} }
    : { type: "text", text: "" };
  const delta = call
    ? { type: "input_json_delta", partial_json: JSON.stringify(call.input) }
    : { type: "text_delta", text: "done" };
  return [
    event("message_start", {
      message: {
        id: `msg_${n}`, type: "message", role: "assistant", model: "claude-opus-5-5", content: [],
        stop_reason: null, stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
      },
    }),
    event("content_block_start", { index: 0, content_block: block }),
    event("content_block_delta", { index: 0, delta }),
    event("content_block_stop", { index: 0 }),
    event("message_delta", { delta: { stop_reason: call ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } }),
    event("message_stop", {}),
  ].join("");
}

let n = 0;
Bun.serve({
  hostname: "127.0.0.1",
  port,
  idleTimeout: 0,
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method !== "POST" || !url.pathname.startsWith("/v1/messages")) return Response.json({});
    let bytes = new Uint8Array(await req.arrayBuffer());
    if (req.headers.get("content-encoding") === "gzip") bytes = Bun.gunzipSync(bytes);
    const body = JSON.parse(new TextDecoder().decode(bytes));
    if (url.pathname.endsWith("count_tokens")) {
      // The client asks this before it returns a big file, so the answer has to grow with the text.
      const input_tokens = estimateTokens(JSON.stringify(body.messages));
      appendFileSync(out, JSON.stringify({ countTokens: input_tokens }) + "\n");
      return Response.json({ input_tokens });
    }
    const results = body.messages.flatMap((m: any) => (Array.isArray(m.content) ? m.content : []))
      .filter((c: any) => c.type === "tool_result").length;
    const isMain = (body.tools ?? []).some((t: any) => t.name === "Bash");
    appendFileSync(out, JSON.stringify({ isMain, results, beta: req.headers.get("anthropic-beta"), body }) + "\n");
    return new Response(stream(isMain ? calls[results] : undefined, ++n), { headers: { "content-type": "text/event-stream" } });
  },
});
