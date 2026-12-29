/**
 * X does not render Markdown: backticks and **bold** show up literally.
 * Strip every backtick (keep the inner text) and line-leading ** bold markers
 * instead of failing the post. Returns the cleaned text plus warnings to log.
 *
 * Shared by the one-shot dig poster (post-once.ts) and the version radar
 * (draft.ts validateChinesePost + twitter.ts postRootThenOfficialReply).
 */
export function stripMarkdownForX(text: string): { text: string; warnings: string[] } {
  const warnings: string[] = [];
  let backticks = 0;
  for (let i = text.indexOf("`"); i !== -1; i = text.indexOf("`", i + 1)) {
    backticks++;
  }
  let out = text;
  if (backticks > 0) {
    out = out.replace(/`/g, "");
    warnings.push(`removed ${backticks} backtick(s); X does not render Markdown`);
  }
  // A line-leading bold marker is impossible without adjacent stars.
  // Check after removing backticks, which can bring two stars together.
  if (!out.includes("**")) return { text: out, warnings };
  let boldLines = 0;
  out = out
    .split("\n")
    .map((line) => {
      // Splitting on LF leaves the CR in CRLF lines; preserve it separately.
      const m = line.match(/^(\s*)\*\*(.*)(\r?)$/);
      if (!m) return line;
      boldLines++;
      // Drop the opening ** and the closing ** that pairs with it on the same line.
      return `${m[1]}${m[2]!.replace(/\*\*/, "")}${m[3]}`;
    })
    .join("\n");
  if (boldLines > 0) {
    warnings.push(`removed line-leading ** bold on ${boldLines} line(s); X does not render Markdown`);
  }
  return { text: out, warnings };
}

/** Strip Markdown and log each warning with a context label; never rejects. */
export function cleanForX(text: string, context: string): string {
  const { text: cleaned, warnings } = stripMarkdownForX(text);
  for (const w of warnings) console.warn(`[warn] ${context}: ${w}`);
  return cleaned;
}
