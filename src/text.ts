// Telegram text made fit for the BUSY Bar's fonts: printable ASCII only. Accents are dropped, typographic quotes
// and dashes become their ASCII cousins, emoji disappear.

const LATIN =
  "AAAAAA#CEEEEIIIIDNOOOOOxOUUUUY##aaaaaa#ceeeeiiiidnooooo/ouuuuy#yAaAaAaCcCcCcCcDdDdEeEeEeEeEeGgGgGgGgHhHhIiIiIiIiIi##JjKkqLlLlLlLlLlNnNnNnnNnOoOoOo##RrRrRrSsSsSsSsTtTtTtUuUuUuUuUuUuWwYyYZzZzZzs";
const MULTI: Record<number, string> = { 198: "AE", 223: "ss", 230: "ae", 338: "OE", 339: "oe" };

function fold(cp: number): string {
  if (cp < 0x80) return cp >= 0x20 ? String.fromCharCode(cp) : cp === 9 || cp === 10 || cp === 13 ? " " : "";
  if (cp === 0xab || cp === 0xbb) return '"';
  if (cp >= 0xc0 && cp < 0x180) {
    const c = LATIN.charAt(cp - 0xc0);
    return c === "#" ? MULTI[cp] || "" : c;
  }
  if (cp === 0xa0 || (cp >= 0x2000 && cp <= 0x200a) || cp === 0x202f) return " ";
  if (cp >= 0x2010 && cp <= 0x2015) return "-";
  if (cp === 0x2018 || cp === 0x2019) return "'";
  if (cp === 0x201c || cp === 0x201d) return '"';
  if (cp === 0x2026) return "...";
  return "";
}

/** A JavaScript string (UTF-16, emoji as surrogate pairs) as clean ASCII on one line. */
export function ascii(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      i++; // an emoji or another astral character: dropped
      continue;
    }
    out += fold(c);
  }
  return out.replace(/\s+/g, " ").trim();
}

/** Upper case for the bar: accents folded first, since the bar's toUpperCase() leaves them. */
export function asciiUpper(s: string): string {
  return ascii(s).toUpperCase();
}
