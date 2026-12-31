import { decodeHtmlEntities } from "./html-entities.ts";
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
  let priorAppBuild: string | undefined;
  // Only the first numbered entry at or after the cursor matters. Walk the
  // existing history instead of copying every older release reference.
  for (let i = cursorIndex; i < all.length; i++) {
    const build = all[i]!.displayVersion;
    if (/^\d+\.\d+$/.test(build)) {
      priorAppBuild = build;
      break;
    }
  }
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
  const seen = new Set<string>();
  // Consume every complete tag, not just <li>, so markup-like quoted
  // metadata on other elements cannot be mistaken for a release entry.
  const openRe = htmlTags();
  let om: RegExpExecArray | null;
  while ((om = openRe.exec(cleaned)) !== null) {
    if (om[1]?.toLowerCase() !== "li") continue;
    const attrs = om[2] ?? "";
    const [id, topicsRaw] = entryAttrs(attrs);
    if (!id || !topicsRaw) continue;
    if (!/^codex-\d{4}-\d{2}-\d{2}/.test(id)) continue;
    // Check complete comma-delimited tokens without materializing split/map/filter arrays.
    if (!/(?:^|,)\s*codex-app\s*(?:,|$)/.test(topicsRaw)) continue;

    const innerStart = om.index + om[0].length;
    // Bound the search window; changelog entries are far smaller than the full page.
    const windowEnd = Math.min(cleaned.length, innerStart + 80_000);
    const innerEnd = findMatchingLiEnd(cleaned, innerStart, windowEnd);
    if (innerEnd < 0) throw new Error(`[codex_app] unclosed li for ${id}`);
    const inner = cleaned.slice(innerStart, innerEnd);
    // Resume at the real closing tag; the scanner skips non-opening tags.
    openRe.lastIndex = innerEnd;

    const titleHtml = textBetween(inner, "h3") ?? "";
    const articleHtml = textBetween(inner, "article") ?? inner;
    const titleText = htmlToText(titleHtml).trim();
    const { title, version: titleVersion } = parseTitle(titleText);
    const notes = articleToNotes(articleHtml);
    if (!notes.trim()) {
      throw new Error(`[codex_app] empty notes for ${id}`);
    }

    // Validate notes on every entry, including duplicates, before retaining
    // the first release with each id. No second full release collection is needed.
    const release: Release = {
      product: "codex_app",
      version: id,
      displayVersion: titleVersion ?? announcementDay(inner, id),
      title: title || titleText || id,
      notes,
      url: `${CHANGELOG_URL}#${id}`,
    };
    if (seen.has(id)) continue;
    seen.add(id);
    releases.push(release);
  }
  return releases;
}

/** Scan complete tags, treating single- and double-quoted values as opaque. */
function htmlTags(): RegExp {
  return /<(\/?[a-z][a-z0-9:-]*)(?=[\s/>])((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
}

/** Depth-aware </li> finder starting after an opening <li...>. */
function findMatchingLiEnd(html: string, from: number, until = html.length): number {
  // Scan the original string: lowercasing can change offsets (e.g. İ).
  // Ignore list-shaped text in quoted attributes, as in the entry scanner.
  let depth = 1;
  for (const tag of html.slice(from, until).matchAll(htmlTags())) {
    const name = tag[1]!.toLowerCase();
    if (name === "li") depth++;
    else if (name === "/li" && --depth === 0) return from + tag.index;
  }
  return -1;
}

/** Best-effort id ordering for tests; live walks use document order instead. */
export function compareChangelogIds(a: string, b: string): number {
  return a.localeCompare(b);
}

function attrTokens(attrs: string) {
  // Tokenize complete attribute values before checking a name, so `data-id`
  // and attribute-like text inside quoted metadata cannot impersonate `id`.
  return attrs.matchAll(/\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g);
}

function entryAttrs(attrs: string): [string | null, string | null] {
  // Read the two entry fields with one traversal. Undefined means not yet
  // encountered; null retains the existing first valueless occurrence.
  let id: string | null | undefined;
  let topics: string | null | undefined;
  for (const [, key, double, single, bare] of attrTokens(attrs)) {
    const name = key?.toLowerCase();
    const value = double ?? single ?? bare ?? null;
    if (name === "id" && id === undefined) id = value;
    else if (name === "data-codex-topics" && topics === undefined) topics = value;
    if (id !== undefined && topics !== undefined) break;
  }
  return [id ?? null, topics ?? null];
}

function attr(attrs: string, name: string): string | null {
  for (const [, key, double, single, bare] of attrTokens(attrs)) {
    if (key?.toLowerCase() === name) return double ?? single ?? bare ?? null;
  }
  return null;
}

function textBetween(html: string, name: string): string | null {
  // Use the same complete-tag scanner as the surrounding list parser.
  // A title or body boundary inside quoted metadata is not an HTML element.
  let start: number | undefined;
  let depth = 0;
  for (const tag of html.matchAll(htmlTags())) {
    const actual = tag[1]!.toLowerCase();
    if (actual === name) {
      if (depth++ === 0) start = tag.index + tag[0].length;
    } else if (actual === "/" + name && depth > 0 && --depth === 0) {
      return html.slice(start, tag.index);
    }
  }
  return null;
}

/** Keep date-only headings parseable without shifting the source day across time zones. */
function announcementDay(inner: string, id: string): string {
  // The article can mention a future launch date unrelated to this entry.
  let start: number | undefined;
  let attrs = "";
  let content = "";
  for (const tag of inner.matchAll(htmlTags())) {
    const name = tag[1]!.toLowerCase();
    if (name === "article") break;
    if (name === "time" && start === undefined) {
      start = tag.index + tag[0].length;
      attrs = tag[2] ?? "";
    } else if (name === "/time" && start !== undefined) {
      content = inner.slice(start, tag.index);
      const datetime = attr(attrs, "datetime");
      const day = datetime?.match(/^(\d{4}-\d{2}-\d{2})(?=[T\s]|$)/i)?.[1];
      if (day) return day;
      break;
    }
  }
  const visible = htmlToText(content);
  return /^\d{4}-\d{2}-\d{2}$/.test(visible) ? visible : id.slice(6, 16);
}

function parseTitle(text: string): { title: string; version: string | null } {
  const match = text.match(/\b(\d+\.\d+(?:\.\d+)?)\s*$/);
  if (!match) return { title: text, version: null };
  return { title: text.slice(0, -match[0].length).trim(), version: match[1]! };
}


function htmlToText(html: string): string {
  return htmlToLines(html).join("\n");
}

/** Return trimmed, nonempty lines so fallback callers can use them directly. */
function htmlToLines(html: string): string[] {
  // Strip complete tags, including any greater-than characters in quoted
  // tooltips or metadata, rather than leaking attributes into release prose.
  const withBreaks = html.replace(/<(?:"[^"]*"|'[^']*'|[^'">])+>/g, (tag) => {
    if (/^<\/(p|h1|h2|h3|h4|h5|h6|div|section|article|ul|ol|li)[ \t\r\n\f]*>$/i.test(tag) ||
        /^<br(?=[\s/>])/i.test(tag)) return "\n";
    if (/^<li\b/i.test(tag)) return "\n- ";
    return "";
  });
  // Compact normalized lines into the split array itself, retaining the
  // same whitespace and empty-line policy without two intermediate arrays.
  const lines = decodeHtmlEntities(withBreaks).split("\n");
  let write = 0;
  for (let read = 0; read < lines.length; read++) {
    const line = lines[read]!.replace(/\s+/g, " ").trim();
    if (line) lines[write++] = line;
  }
  lines.length = write;
  return lines;
}

/** Find real section headings, ignoring markup-shaped attribute values. */
function* articleSections(html: string): Generator<[string, string]> {
  let start: number | undefined;
  let end: number | undefined;
  let bodyStart = 0;
  for (const tag of html.matchAll(htmlTags())) {
    const name = tag[1]!.toLowerCase();
    if (name === "h3") {
      // Preserve best-effort handling of malformed nested headings: the
      // first real closing heading ends the currently open title.
      if (start !== undefined && end === undefined) continue;
      if (start !== undefined && end !== undefined) {
        yield [html.slice(start, end), html.slice(bodyStart, tag.index)];
      }
      start = tag.index + tag[0].length;
      end = undefined;
    } else if (name === "/h3" && start !== undefined && end === undefined) {
      end = tag.index;
      bodyStart = tag.index + tag[0].length;
    }
  }
  if (start !== undefined && end !== undefined) {
    yield [html.slice(start, end), html.slice(bodyStart)];
  }
}

/** Find actual element boundaries, not tag-shaped text in quoted metadata. */
function* flatElementContents(html: string, name: string): Generator<string> {
  let start: number | undefined;
  for (const tag of html.matchAll(htmlTags())) {
    const actual = tag[1]!.toLowerCase();
    if (actual === name && start === undefined) {
      start = tag.index + tag[0].length;
    } else if (actual === "/" + name && start !== undefined) {
      yield html.slice(start, tag.index);
      start = undefined;
    }
  }
}

/**
 * Turn article prose into filter-friendly markdown:
 * feature h3 → `- Title: first paragraph`
 * bug-fix heading → `## Bug Fixes` then list items.
 */
export function articleToNotes(articleHtml: string): string {
  const parts: string[] = [];
  let matched = false;
  let inFixSection = false;
  for (const [headingHtml, body] of articleSections(articleHtml)) {
    matched = true;
    const heading = htmlToText(headingHtml).trim();
    if (/bug\s*fix|other improvements/i.test(heading)) {
      inFixSection = true;
      parts.push("## Bug Fixes");
      for (const content of flatElementContents(body, "li")) {
        const item = htmlToText(content).trim();
        if (item) parts.push(`- Fixed ${item.replace(/^\s*Fixed\s+/i, "")}`);
      }
      continue;
    }
    let summary = "";
    for (const paragraph of flatElementContents(body, "p")) {
      summary = htmlToText(paragraph).trim();
      if (summary) break;
    }
    summary ||= htmlToLines(body)[0] ?? "";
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
    for (const line of htmlToLines(articleHtml)) parts.push(`- ${line}`);
  }
  return parts.join("\n");
}
