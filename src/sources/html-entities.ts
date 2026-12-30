// HTML numeric-reference replacements for 0x80..0x9F. The five undefined
// positions retain their original control scalar.
const LEGACY_NUMERIC = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ";

export function decodeHtmlEntities(text: string): string {
  // Decode only the source reference, never the replacement text: HTML
  // examples may intentionally display entity spellings such as &lt;.
  return text.replace(/&(?:nbsp|amp|lt|gt|quot|apos|lsquo|rsquo|ldquo|rdquo|ndash|mdash|hellip|#\d+|#[xX][0-9a-fA-F]+);/g, (entity) => {
    switch (entity) {
      case "&nbsp;": return " ";
      case "&amp;": return "&";
      case "&lt;": return "<";
      case "&gt;": return ">";
      case "&quot;": return '"';
      case "&apos;": return "'";
      case "&lsquo;": return "‘";
      case "&rsquo;": return "’";
      case "&ldquo;": return "“";
      case "&rdquo;": return "”";
      case "&ndash;": return "–";
      case "&mdash;": return "—";
      case "&hellip;": return "…";
      default: {
        const digits = entity.slice(2, -1);
        const point = /^[xX]/.test(digits)
          ? Number.parseInt(digits.slice(1), 16)
          : Number(digits);
        // HTML replaces invalid Unicode scalar references instead of throwing.
        if (!Number.isInteger(point) || point <= 0 || point > 0x10FFFF ||
            (point >= 0xD800 && point <= 0xDFFF)) return "\uFFFD";
        if (point >= 0x80 && point <= 0x9F) return LEGACY_NUMERIC[point - 0x80]!;
        return String.fromCodePoint(point);
      }
    }
  });
}
