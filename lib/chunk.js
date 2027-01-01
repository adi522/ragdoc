const TARGET_WORDS = 650;
const OVERLAP_WORDS = 90;

export function chunkPages(pages) {
  const chunks = [];
  for (const p of pages) {
    const words = String(p.text || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    if (words.length < 8) continue;
    let start = 0;
    while (start < words.length) {
      const end = Math.min(start + TARGET_WORDS, words.length);
      const text = words.slice(start, end).join(" ").trim();
      if (text.length > 60) chunks.push({ page: p.page, text });
      if (end >= words.length) break;
      start = end - OVERLAP_WORDS;
    }
  }
  return chunks;
}
