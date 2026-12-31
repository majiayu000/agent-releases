import type { Release } from "./types.ts";
import { compareVersionIds } from "../versions.ts";

type GhRelease = {
  tag_name: string;
  html_url: string;
  body: string | null;
  name: string | null;
  draft?: boolean;
  prerelease?: boolean;
};

const PER_PAGE = 30;
const MAX_PAGES = 10;

function ghHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "agent-releases-bot",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

function toRelease(rel: GhRelease, sections: ReadonlyMap<string, string>): Release {
  const tag = rel.tag_name.replace(/^v/, "");
  let notes = rel.body?.trim() || "";
  if (notes.length < 40) {
    const section = sections.get(tag);
    if (section) notes = section;
  }
  if (!notes) throw new Error(`Missing Claude release notes: ${tag}`);
  return {
    product: "claude",
    version: tag,
    displayVersion: tag,
    title: rel.name || `Claude Code ${tag}`,
    notes,
    url: rel.html_url,
  };
}

/** Tip-only (newest stable). Used for seed. */
export async function fetchLatestClaude(): Promise<Release | null> {
  const list = await fetchClaudeSince(null);
  return list[0] ?? null;
}

/**
 * Paginate GitHub releases until we pass last_seen or hit MAX_PAGES.
 * Returns newest-first stables, or only the first stable when seeding.
 */
async function fetchClaudeReleasePages(
  afterVersion: string | null,
): Promise<GhRelease[]> {
  const headers = ghHeaders();
  const all: GhRelease[] = [];
  const seenTags = new Set<string>();
  let foundLastSeen = afterVersion === null;

  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await fetch(
      `https://api.github.com/repos/anthropics/claude-code/releases?per_page=${PER_PAGE}&page=${page}`,
      { headers },
    );
    if (!res.ok) {
      throw new Error(`Claude API HTTP ${res.status} page=${page}`);
    }
    const list = (await res.json()) as GhRelease[];
    if (list.length === 0) break;

    for (const rel of list) {
      if (rel.draft || rel.prerelease || !/^v?\d+\.\d+\.\d+$/.test(rel.tag_name)) continue;
      if (afterVersion === null) return [rel];
      // Retain only newer rows, but scan the complete boundary page:
      // GitHub can return releases out of version order.
      if (compareVersionIds(rel.tag_name, afterVersion) <= 0) {
        foundLastSeen = true;
        continue;
      }
      // A newly published release can shift a tag onto the next page.
      // Keep its first stable occurrence so the radar sees one version step.
      if (seenTags.has(rel.tag_name)) continue;
      seenTags.add(rel.tag_name);
      all.push(rel);
    }
    if (afterVersion !== null && foundLastSeen) break;

    if (list.length < PER_PAGE) break;
  }

  if (afterVersion !== null && !foundLastSeen) {
    throw new Error(`[claude] incomplete release history before ${afterVersion}`);
  }

  return all;
}

/**
 * Releases newer than `afterVersion` (exclusive), oldest-first.
 * Pass `null` to get only the tip (for seeding).
 *
 * The version list always comes from GitHub. CHANGELOG.md only fills in notes
 * when a GitHub release body is missing or too short — it never replaces the walk.
 */
export async function fetchClaudeSince(afterVersion: string | null): Promise<Release[]> {
  const stables = await fetchClaudeReleasePages(afterVersion);
  if (afterVersion === null) {
    const tip = stables[0];
    if (!tip) throw new Error("Claude API returned no stable releases");
    const md = (tip.body?.trim().length ?? 0) < 40 ? await fetchChangelogMd() : null;
    const sections = md ? extractChangelogSections(md, [tip.tag_name.replace(/^v/, "")]) : new Map<string, string>();
    return [toRelease(tip, sections)];
  }

  const neededTags: string[] = [];
  const mapped: { rel: GhRelease; tag: string }[] = [];
  for (const rel of stables) {
    const tag = rel.tag_name.replace(/^v/, "");
    mapped.push({ rel, tag });
    if ((rel.body?.trim().length ?? 0) < 40) neededTags.push(tag);
  }

  // API is newest-first; we want oldest-first
  mapped.sort((a, b) => compareVersionIds(a.tag, b.tag));

  const md = neededTags.length ? await fetchChangelogMd() : null;
  const sections = md ? extractChangelogSections(md, neededTags) : new Map<string, string>();
  const out: Release[] = [];
  for (const { rel } of mapped) {
    out.push(toRelease(rel, sections));
  }
  return out;
}

async function fetchChangelogMd(): Promise<string | null> {
  const mdRes = await fetch(
    "https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md",
    { headers: { "User-Agent": "agent-releases-bot" } },
  );
  if (!mdRes.ok) throw new Error(`Claude changelog HTTP ${mdRes.status}`);
  return mdRes.text();
}

function extractChangelogSections(md: string, versions: string[]): Map<string, string> {
  const needed = new Set(versions);
  const sections = new Map<string, string>();
  // Code examples can contain headings, including examples of version headers.
  // Track the opener so a shorter run or a different marker cannot close it.
  let fence: string | undefined;
  let comment = false;
  let selected: { version: string; start: number } | undefined;
  // Finalize only requested sections. Cache even an empty first occurrence so
  // duplicate headers cannot change the original first-match fallback.
  const finish = (end: number) => {
    if (!selected) return;
    sections.set(selected.version, md.slice(selected.start, end).trim());
    needed.delete(selected.version);
    selected = undefined;
  };
  for (const match of md.matchAll(/^ {0,3}(`{3,}|~{3,}|##(?=[ \t]|$)|<!--)(.*)$|^.*-->.*$/gm)) {
    const marker = match[1];
    const tail = match[2] ?? "";
    // A Markdown HTML comment block can contain complete example headings
    // and fence markers. Only its closing delimiter ends that block.
    if (comment) {
      if (match[0].includes("-->")) comment = false;
    } else if (fence) {
      if (marker?.startsWith(fence) && !tail.trim()) fence = undefined;
    } else if (marker === "<!--") {
      comment = !tail.includes("-->");
    } else if (!marker) {
      continue;
    } else if (marker !== "##") {
      if (!marker.startsWith("`") || !tail.includes("`")) fence = marker;
    } else {
      finish(match.index);
      if (needed.size === 0) break;
      const version = tail.trim().replace(/[ \t]+#+$/, "");
      if (needed.has(version)) selected = { version, start: match.index + match[0].length };
    }
  }
  finish(md.length);
  return sections;
}
