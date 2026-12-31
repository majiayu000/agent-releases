/** The fixed script the mock model replays. Same for every client version. */
export interface PlannedCall {
  id: string;
  tool: "Bash" | "Read";
  input: Record<string, unknown>;
  label: string;
}

const bash = (id: string, command: string, label: string): PlannedCall => ({
  id: `toolu_${id}`,
  tool: "Bash",
  input: { command, description: label },
  label,
});

const read = (id: string, file: string, label: string): PlannedCall => ({
  id: `toolu_${id}`,
  tool: "Read",
  input: { file_path: `/tmp/cc-compare/project/${file}` },
  label,
});

const notes = (n: number, line = "note") => Array.from({ length: n }, (_, i) => `${line} ${i + 1}\n`).join("");

/** Files the Read calls open. run-one.sh writes them into the project folder. */
export const FIXTURES: Record<string, string> = {
  "small.txt": notes(50),
  "lines-3000.txt": notes(3000),
  "lines-6000.txt": notes(6000),
  "lines-12000.txt": notes(12000),
  "lines-30000.txt": notes(30000),
  "chinese-1600.txt": notes(1600, "这一行是用来检查读取上限的中文笔记内容"),
};

export const SUITES: Record<string, PlannedCall[]> = {
  base: [
    bash("short", "seq 1 400", "short output"),
    bash("medium", "seq 1 4000", "medium output"),
    bash("long", "seq 1 20000", "output above the inline limit"),
    bash("fail", "ls no-such-file", "failing command"),
    read("read_small", "small.txt", "file with 50 lines"),
    read("read_3000", "lines-3000.txt", "file with 3,000 short lines"),
    read("read_6000", "lines-6000.txt", "file with 6,000 short lines"),
    read("read_12000", "lines-12000.txt", "file with 12,000 short lines"),
    read("read_chinese", "chinese-1600.txt", "file with 1,600 lines of Chinese"),
    read("read_30000", "lines-30000.txt", "file with 30,000 short lines"),
  ],
  slow: [
    bash("slow", "sleep 100; echo slow-done", "command that takes 100 seconds"),
    bash("after", "seq 1 5", "short command after a slow one"),
  ],
};

/** Only these exact commands are allowed. Nothing else can run without a prompt. */
export function allowedTools(calls: PlannedCall[]): string[] {
  return calls.map((c) => (c.tool === "Bash" ? `Bash(${String(c.input["command"])})` : "Read"));
}

/**
 * A rough count: 3.5 ASCII characters a token, one token for any other character.
 * It is not a real tokenizer. It only has to be the same for every version.
 */
export function estimateTokens(text: string): number {
  // Avoid allocating a filtered copy. Keep the historical UTF-16 code-unit
  // count (including surrogate halves), not a code-point or tokenizer count.
  if (!/[^\x00-\x7f]/.test(text)) return Math.ceil(text.length / 3.5);
  let ascii = 0;
  let i = 0;
  for (; i + 3 < text.length; i += 4) {
    const a = text.charCodeAt(i);
    const b = text.charCodeAt(i + 1);
    const c = text.charCodeAt(i + 2);
    const d = text.charCodeAt(i + 3);
    if ((a | b | c | d) <= 0x7f) ascii += 4;
    else ascii += Number(a <= 0x7f) + Number(b <= 0x7f) + Number(c <= 0x7f) + Number(d <= 0x7f);
  }
  for (; i < text.length; i++) if (text.charCodeAt(i) <= 0x7f) ascii++;

  return Math.ceil(ascii / 3.5) + (text.length - ascii);
}
