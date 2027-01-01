// Citations are only shown when the quote really appears in the passage the
// model says it came from. Nothing the model writes is trusted on its own.

const QUOTES = /[\u2018\u2019\u201b]/g;
const DOUBLE = /[\u201c\u201d]/g;
const DASHES = /[\u2010-\u2015\u2212]/g;
const SPACES = /[\s\u00a0]+/g;

export function normalize(text) {
  return String(text || "")
    .replace(QUOTES, "'")
    .replace(DOUBLE, '"')
    .replace(DASHES, "-")
    .replace(SPACES, " ")
    .trim()
    .toLowerCase();
}

export const MIN_QUOTE_CHARS = 8;

export function isQuoteFromPassage(quote, passageText) {
  const q = normalize(quote);
  if (q.length < MIN_QUOTE_CHARS) return false;
  return normalize(passageText).includes(q);
}

export function verifyCitations(citations, passages, limit = 4) {
  const byId = new Map((passages || []).map((p) => [String(p.id), p]));
  const out = [];
  for (const c of Array.isArray(citations) ? citations : []) {
    if (!c || !c.id) continue;
    const p = byId.get(String(c.id));
    if (!p) continue;
    if (!isQuoteFromPassage(c.quote, p.text)) continue;
    const quote = String(c.quote).trim();
    if (out.some((o) => o.id === p.id && normalize(o.quote) === normalize(quote))) continue;
    out.push({
      id: p.id,
      quote,
      docName: p.docName || "document",
      page: Number(p.page) || 0,
      passage: String(p.text || ""),
    });
    if (out.length >= limit) break;
  }
  return out;
}
