import type { Release } from "./types.ts";

const CHANGELOG_URL = "https://developers.openai.com/codex/changelog";

/** Tip-only (newest). Used for seed. */
export async function fetchLatestCodexApp(): Promise<Release | null> {
  const list = await fetchCodexAppSince(null);
  return list[0] ?? null;
}

/**
 * Codex App entries from developers.openai.com/codex/changelog.
 * Only `data-codex-topics` that include `codex-app` (comma-separated OK).
 * Pass `null` to get only the tip (for seeding).
 */
export async function fetchCodexAppSince(
  afterVersion: string | null,
): Promise<Release[]> {
  const html = await fetchChangelogHtml();
  // Document order from the page (newest first). Do not sort by slug.
  const all = parseCodexAppEntries(html);
  if (all.length === 0) {
    throw new Error("[codex_app] could not parse any Codex App changelog entries");
  }

  if (afterVersion === null) return [all[0]!];

  const cursorIndex = all.findIndex((release) => release.version === afterVersion);
  if (cursorIndex < 0) {
    throw new Error(`Codex App changelog history does not reach ${afterVersion}`);
  }

  // Entries before the cursor in document order are newer; walk oldest-first.
  const newer = all.slice(0, cursorIndex).reverse();
  // Include the cursor (or its nearest older numbered entry) as the baseline.
  // Slug dates can differ from build dates; do not infer builds from the slug.
  let priorAppBuild = all.slice(cursorIndex).find(release => /^\d+\.\d+$/.test(release.displayVersion))?.displayVersion;
  for (const release of newer) {
    if (priorAppBuild) release.previousAppBuild = priorAppBuild;
    if (/^\d+\.\d+$/.test(release.displayVersion)) priorAppBuild = release.displayVersion;
  }
  console.log(
    `[codex_app] parsed ${all.length} app entries; ${newer.length} newer than ${afterVersion}`,
  );
  return newer;
}

async function fetchChangelogHtml(): Promise<string> {
  const res = await fetch(CHANGELOG_URL, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (compatible; agent-releases/0.1; +https://github.com/majiayu000/agent-releases)",
      Accept: "text/html,application/xhtml+xml",
    },
  });
  if (!res.ok) throw new Error(`Codex App changelog HTTP ${res.status}`);
  const html = await res.text();
  if (
    /cf-error|Attention Required|just a moment|cloudflare/i.test(html) &&
    !/data-codex-topics/i.test(html)
  ) {
    throw new Error(
      "[codex_app] changelog HTML looks blocked or missing Codex topic markers",
    );
  }
  return html;
}

/** Exported for tests. Newest-first document order does not matter; ids are sorted by caller. */
export function parseCodexAppEntries(html: string): Release[] {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, "\n")
    .replace(/<style[\s\S]*?<\/style>/gi, "\n")
    .replace(/<!--[\s\S]*?-->/g, "");

  const releases: Release[] = [];
  // Consume quoted values before the tag boundary; `>` inside metadata is text.
  const openRe = /<li(?=[\s>])((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
  let om: RegExpExecArray | null;
  while ((om = openRe.exec(cleaned)) !== null) {
    const attrs = om[1] ?? "";
    const id = attr(attrs, "id");
    const topicsRaw = attr(attrs, "data-codex-topics");
    if (!id || !topicsRaw) continue;
    if (!/^codex-\d{4}-\d{2}-\d{2}/.test(id)) continue;
    const topics = topicsRaw.split(",").map((t) => t.trim()).filter(Boolean);
    if (!topics.includes("codex-app")) continue;

    const innerStart = om.index + om[0].length;
    // Bound the search window; changelog entries are far smaller than the full page.
    const windowEnd = Math.min(cleaned.length, innerStart + 80_000);
    const innerEnd = findMatchingLiEnd(cleaned, innerStart, windowEnd);
    if (innerEnd < 0) throw new Error(`[codex_app] unclosed li for ${id}`);
    const inner = cleaned.slice(innerStart, innerEnd);
    openRe.lastIndex = innerEnd + 5;

    const titleHtml = textBetween(inner, /<h3\b[^>]*>/i, /<\/h3>/i) ?? "";
    const articleHtml = textBetween(inner, /<article\b[^>]*>/i, /<\/article>/i) ?? inner;
    const titleText = htmlToText(titleHtml).trim();
    const { title, version: titleVersion } = parseTitle(titleText);
    const notes = articleToNotes(articleHtml);
    if (!notes.trim()) {
      throw new Error(`[codex_app] empty notes for ${id}`);
    }

    releases.push({
      product: "codex_app",
      version: id,
      displayVersion: titleVersion ?? announcementDay(inner, id),
      title: title || titleText || id,
      notes,
      url: `${CHANGELOG_URL}#${id}`,
    });
  }

  const seen = new Set<string>();
  const unique: Release[] = [];
  for (const r of releases) {
    if (seen.has(r.version)) continue;
    seen.add(r.version);
    unique.push(r);
  }
  return unique;
}

/** Depth-aware </li> finder starting after an opening <li...>. */
function findMatchingLiEnd(html: string, from: number, until = html.length): number {
  // Scan the original string: lowercasing can change offsets (e.g. İ).
  // Require a tag boundary so a <link> element cannot increase list depth.
  let depth = 1;
  for (const tag of html.slice(from, until).matchAll(/<li(?=[\s>])|<\/li>/gi)) {
    if (tag[0][1] !== "/") depth++;
    else if (--depth === 0) return from + tag.index;
  }
  return -1;
}

/** Best-effort id ordering for tests; live walks use document order instead. */
export function compareChangelogIds(a: string, b: string): number {
  return a.localeCompare(b);
}

function attr(attrs: string, name: string): string | null {
  // Tokenize complete attribute values before checking the name, so `data-id`
  // and attribute-like text inside quoted metadata cannot impersonate `id`.
  for (const [, key, double, single, bare] of attrs.matchAll(/\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    if (key?.toLowerCase() === name) return double ?? single ?? bare ?? null;
  }
  return null;
}

function textBetween(html: string, open: RegExp, close: RegExp): string | null {
  const om = open.exec(html);
  if (!om) return null;
  const start = om.index + om[0].length;
  close.lastIndex = start;
  const cm = close.exec(html);
  if (!cm) return null;
  return html.slice(start, cm.index);
}

/** Keep date-only headings parseable without shifting the source day across time zones. */
function announcementDay(inner: string, id: string): string {
  // The article can mention a future launch date unrelated to this entry.
  const header = inner.split(/<article(?=[\s>])/i, 1)[0]!;
  const time = header.match(/<time(?=[\s>])((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/time>/i);
  // Consume complete quoted values before looking for a real datetime attribute.
  const attrs = time?.[1] ?? "";
  for (const [, day] of attrs.matchAll(/"[^"]*"|'[^']*'|\sdatetime\s*=\s*["']?(\d{4}-\d{2}-\d{2})(?=[T\s"']|$)/gi)) {
    if (day) return day;
  }
  const visible = htmlToText(time?.[2] ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(visible) ? visible : id.slice(6, 16);
}

function parseTitle(text: string): { title: string; version: string | null } {
  const match = text.match(/\b(\d+\.\d+(?:\.\d+)?)\s*$/);
  if (!match) return { title: text, version: null };
  return { title: text.slice(0, -match[0].length).trim(), version: match[1]! };
}

function decodeHtmlEntities(text: string): string {
  // Decode only the source reference, never the replacement text: HTML
  // examples may intentionally display entity spellings such as &lt;.
  return text.replace(/&(?:nbsp|amp|lt|gt|quot|#\d+|#[xX][0-9a-fA-F]+);/g, (entity) => {
    switch (entity) {
      case "&nbsp;": return " ";
      case "&amp;": return "&";
      case "&lt;": return "<";
      case "&gt;": return ">";
      case "&quot;": return '"';
      default: {
        const digits = entity.slice(2, -1);
        const point = /^[xX]/.test(digits)
          ? Number.parseInt(digits.slice(1), 16)
          : Number(digits);
        // HTML replaces invalid Unicode scalar references instead of throwing.
        if (!Number.isInteger(point) || point <= 0 || point > 0x10FFFF ||
            (point >= 0xD800 && point <= 0xDFFF)) return "\uFFFD";
        return String.fromCodePoint(point);
      }
    }
  });
}

function htmlToText(html: string): string {
  const withBreaks = html
    .replace(/<\/(p|h1|h2|h3|h4|h5|h6|div|section|article|ul|ol|li)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n- ");
  return decodeHtmlEntities(withBreaks.replace(/<[^>]+>/g, ""))
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * Turn article prose into filter-friendly markdown:
 * feature h3 → `- Title: first paragraph`
 * bug-fix heading → `## Bug Fixes` then list items.
 */
export function articleToNotes(articleHtml: string): string {
  const parts: string[] = [];
  const sectionRe = /<h3\b[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3\b|$)/gi;
  let m: RegExpExecArray | null;
  let matched = false;
  let inFixSection = false;
  while ((m = sectionRe.exec(articleHtml)) !== null) {
    matched = true;
    const heading = htmlToText(m[1] ?? "").trim();
    const body = m[2] ?? "";
    if (/bug\s*fix|other improvements/i.test(heading)) {
      inFixSection = true;
      parts.push("## Bug Fixes");
      const items = [...body.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((x) =>
        htmlToText(x[1] ?? "").trim()
      ).filter(Boolean);
      for (const item of items) parts.push(`- Fixed ${item.replace(/^\s*Fixed\s+/i, "")}`);
      continue;
    }
    let summary = "";
    for (const [, paragraph] of body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
      summary = htmlToText(paragraph ?? "").trim();
      if (summary) break;
    }
    summary ||= htmlToText(body).split("\n").find(Boolean) ?? "";
    if (!heading && !summary) continue;
    // pickBullets excludes a fix section until a heading of the same depth.
    if (inFixSection) {
      parts.push("## Features");
      inFixSection = false;
    }
    parts.push(summary ? `- ${heading}: ${summary}` : `- ${heading}`);
  }
  if (!matched) {
    // Fallback: keep every nonempty line as a bullet (not only the first).
    for (const line of htmlToText(articleHtml).split("\n")) {
      const trimmed = line.trim();
      if (trimmed) parts.push(`- ${trimmed}`);
    }
  }
  return parts.join("\n");
}
