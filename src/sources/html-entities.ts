export function decodeHtmlEntities(text: string): string {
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
