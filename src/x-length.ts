/**
 * Approximate X/Twitter weighted length:
 * - URLs count as ~23
 * - non-ASCII (incl. CJK) ~2
 * - ASCII ~1
 */
export const X_WEIGHTED_LIMIT = 280;

export function weightedXLength(text: string): number {
  const urls = /https?:\/\/[^\s]+/gi;
  let weight = 0;
  let start = 0;
  for (let link = urls.exec(text); link !== null; link = urls.exec(text)) {
    weight += spanWeight(text, start, link.index) + 23;
    start = urls.lastIndex;
  }
  return weight + spanWeight(text, start, text.length);
}

function spanWeight(text: string, start: number, end: number): number {
  let weight = 0;
  for (let i = start; i < end; i++) {
    const code = text.codePointAt(i) ?? 0;
    weight += code > 0x7f ? 2 : 1;
    if (code > 0xffff) i++;
  }
  return weight;
}
