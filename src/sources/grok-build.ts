import { decodeHtmlEntities } from "./html-entities.ts";
import type { Release } from "./types.ts";
import { compareVersionIds } from "../versions.ts";
import { proseLines, sectionLines } from "../filter.ts";

/** Tip-only (newest). Used for seed. */
export async function fetchLatestGrokBuild(): Promise<Release | null> {
  const list = await fetchGrokBuildSince(null);
  return list[0] ?? null;
}

/**
 * Parse https://x.ai/build/changelog for version blocks (oldest-first walk).
 * Pass `null` to get only the tip (for seeding).
 * Throws if HTML is blocked/unparseable (fail product — no silent null forever).
 */
export async function fetchGrokBuildSince(
  afterVersion: string | null,
): Promise<Release[]> {
  const html = await fetchChangelogHtml();
  const all = parseVersionBlocks(html);
  if (all.length === 0) {
    throw new Error(
      "[grok_build] could not parse any version blocks from changelog HTML",
    );
  }

  if (afterVersion === null) return [all.reduce((latest, release) =>
    compareVersionIds(release.version, latest.version) > 0 ? release : latest)];

  let reached = false;
  const newer: Release[] = [];
  for (const release of all) {
    if (compareVersionIds(release.version, afterVersion) > 0) newer.push(release);
    else reached = true;
  }
  if (!reached) {
    throw new Error(`Grok changelog history does not reach ${afterVersion}`);
  }
  newer.sort((a, b) => compareVersionIds(a.version, b.version));

  console.log(
    `[grok_build] parsed ${all.length} blocks; ${newer.length} newer than ${afterVersion}`,
  );
  return newer;
}

async function fetchChangelogHtml(): Promise<string> {
  const res = await fetch("https://x.ai/build/changelog", {
    headers: {
      // Browser-like UA: bare bot UA gets 403 from some edges.
      "User-Agent":
        "Mozilla/5.0 (compatible; agent-releases/0.1; +https://github.com/majiayu000/agent-releases)",
      Accept: "text/html,application/xhtml+xml",
    },
  });
  if (!res.ok) throw new Error(`Grok Build changelog HTTP ${res.status}`);
  const html = await res.text();
  if (
    /cf-error|Attention Required|just a moment|cloudflare/i.test(html) &&
    !/Grok Build/i.test(html)
  ) {
    throw new Error(
      "[grok_build] changelog HTML looks blocked (Cloudflare) or empty of Grok Build content",
    );
  }
  return html;
}

/** Exported for selfcheck. */
export function parseVersionBlocks(html: string): Release[] {
  // Strip scripts/styles to reduce noise
  // Next.js / React SSR inserts empty comments between text nodes, e.g.
  // `Grok Build <!-- -->1.0.25` and `v<!-- -->1.0.25`. Strip before match.
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, "\n")
    .replace(/<style[\s\S]*?<\/style>/gi, "\n")
    .replace(/<!--[\s\S]*?-->/g, "");
  // Ignore fenced examples in every version-marker path and note extraction.
  // Mask rather than collapse lines so document order and boundaries survive.
  const cleaned = [...proseLines(stripped, true)].join("\n");

  // Version detection must see real heading tags, not markup or labels
  // embedded in attribute values. Mask complete tag attributes without
  // changing offsets; note extraction still uses the original cleaned text.
  const markers = cleaned.replace(/<(\/?[a-z][a-z0-9:-]*)(?=[\s/>])(?:"[^"]*"|'[^']*'|[^'">])*>/gi,
    (tag, name: string) => `<${name}${" ".repeat(tag.length - name.length - 2)}>`);

  type Hit = { version: string; index: number };
  const hits: Hit[] = [];
  const seen = new Set<string>();

  const patterns: RegExp[] = [
    /^ {0,3}#{2,6}[ \t]+Grok Build[ \t]+v?(\d+\.\d+\.\d+)/gim,
    /<h[1-6][^>]*>((?:[^<]|<\/?(?:a|b|code|em|i|span|strong)(?=[\s/>])[^>]*>)*)<\/h[1-6]>/gi,
    // Do not re-admit rejected Markdown heading candidates through the fallback.
    /(?<!##[ \t]+)Grok Build\s+v?(\d+\.\d+\.\d+)/gi,
    /Latest\s+v?(\d+\.\d+\.\d+)/gi,
  ];

  for (const re of patterns) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(markers)) !== null) {
      // Formatting inside real HTML headings is presentation, not label text.
      const version = re === patterns[1]
        ? /^\s*Grok\s+Build\s+v?(\d+\.\d+\.\d+)\s*$/i.exec(decodeHtmlEntities(m[1]!.replace(/<[^>]*>/g, "")))?.[1]
        : m[1];
      if (!version) continue;
      if (seen.has(version)) continue;
      // Prefer heading-style hits; skip ultra-late generic matches if we already have many
      seen.add(version);
      hits.push({ version, index: m.index });
    }
    // Scan both heading styles before deciding whether to use generic markers.
    if (re === patterns[1] && hits.length >= 2) break;
  }

  if (hits.length === 0) return [];

  // Sort by document order (newest usually first on the page)
  hits.sort((a, b) => a.index - b.index);

  // Versions are unique when collected; adjacent hits bound the note slices.
  const releases: Release[] = [];
  for (let i = 0; i < hits.length; i++) {
    const { version, index } = hits[i]!;
    const end = hits[i + 1]?.index ?? cleaned.length;
    const chunk = cleaned.slice(index, end);
    const notes = extractNotes(chunk);
    releases.push({
      product: "grok_build",
      version,
      displayVersion: version,
      title: `Grok Build ${version}`,
      notes,
      url: "https://x.ai/build/changelog",
    });
  }

  return releases;
}

/** Match note boundaries using complete tags so quoted markup is opaque. */
function* noteElements(chunk: string): Generator<{ name: string; content: string }> {
  // Consume complete tags to preserve quoted-value boundaries, but keep only
  // note headings and list items in the pairing index. Inline formatting tags
  // can vastly outnumber those boundaries and need not retain match records.
  const tags: { name: string; start: number; end: number }[] = [];
  for (const tag of chunk.matchAll(/<(\/?[a-z][a-z0-9:-]*)(?=[\s/>])(?:"[^"]*"|'[^']*'|[^'">])*>/gi)) {
    const name = tag[1]!.toLowerCase();
    if (/^\/?(?:h[1-6]|li)$/.test(name)) {
      tags.push({ name, start: tag.index, end: tag.index + tag[0].length });
    }
  }
  const nextClose = new Map<string, number>();
  const ends = new Map<number, number>();
  // Keep first-closing-tag semantics even for nested or malformed notes.
  // A missing close must not hide a later well-formed heading or item.
  for (let i = tags.length - 1; i >= 0; i--) {
    const name = tags[i]!.name;
    if (name.startsWith("/")) nextClose.set(name.slice(1), i);
    else {
      const end = nextClose.get(name);
      if (end !== undefined) ends.set(i, end);
    }
  }
  for (let i = 0; i < tags.length; i++) {
    const end = ends.get(i);
    if (end === undefined) continue;
    const start = tags[i]!;
    yield { name: start.name, content: chunk.slice(start.end, tags[end]!.start) };
    i = end;
  }
}

function extractNotes(chunk: string): string {
  // Keep section headings in document order so Bug Fixes remains excluded.
  // Never stop at an item cap: later Features after a long Bug Fixes list must stay.
  const lines: string[] = [];
  let items = 0;
  for (const { name, content } of noteElements(chunk)) {
    // Formatting is not whitespace: /<code>review</code> must stay /review.
    // Keep the existing separators for blocks, line breaks and unknown elements.
    const text = decodeHtmlEntities(content
      .replace(/<\/?(?:a|b|code|del|em|i|kbd|mark|s|samp|small|span|strong|sub|sup|u|var|wbr)(?=[\s/>])(?:"[^"]*"|'[^']*'|[^'">])*>/gi, "")
      .replace(/<(?:"[^"]*"|'[^']*'|[^'">])+>/g, " "))
      .replace(/\s+/g, " ")
      .trim();
    if (name !== "li") {
      const hashes = "#".repeat(Number(name.slice(1)) || 2);
      lines.push(`${hashes} ${text}`);
    } else if (text) {
      lines.push(`- ${text}`);
      items++;
    }
  }
  if (items > 0) return lines.join("\n");

  // Preserve Markdown section boundaries just as the HTML path does.
  // The outer release heading is metadata, not a note section.
  const md: string[] = [];
  let markdownItems = 0;
  for (const { raw, heading, setext } of sectionLines(chunk)) {
    if (setext && heading) {
      if (md.length === 0 && /^Grok Build\s+v?\d+\.\d+\.\d+/i.test(heading.title)) continue;
      md.push(`${"#".repeat(heading.level)} ${heading.title}`);
      continue;
    }
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    const match = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$|^(?:[-*]\s+| {0,3}(?:[-*+]|\d{1,9}[.)])[ \t]+)(.+)$/.exec(line);
    if (!match) continue;
    if (match[1]) {
      if (md.length === 0 && /^Grok Build\s+v?\d+\.\d+\.\d+/i.test(match[2] ?? "")) continue;
      md.push(match[2]?.trim() ? `${match[1]} ${match[2].trim()}` : match[1]);
    } else {
      md.push(`- ${match[3]!.trim()}`);
      markdownItems++;
    }
  }
  if (markdownItems > 0) return md.join("\n");

  const text = chunk
    .replace(/<[^>]+>/g, "\n")
    .replace(/\s+\n/g, "\n")
    .trim();
  return text.slice(0, 1500) || "- See https://x.ai/build/changelog";
}

// TODO(v2): Grok Bot — no stable versioned feed yet (docs/news only). Add when a release API exists.
