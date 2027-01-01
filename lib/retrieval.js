// Retrieval and the answer/refuse decision, kept free of React and fetch so the
// eval script and the tests run exactly the same code as the UI.

export const RETRIEVAL = {
  minScore: 0.3,
  passageScore: 0.22,
  topK: 5,
};

export const REFUSAL_NO_MATCH = "I could not find anything in your documents that answers that.";

export function assertSameDimensions(query, stored) {
  if (!query || !stored) throw new Error("Missing vector");
  if (query.length !== stored.length) {
    throw new Error(
      `Vector size mismatch: question ${query.length}, documents ${stored.length}. Re-upload the documents.`
    );
  }
}

export function cosine(a, b) {
  assertSameDimensions(a, b);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function rankChunks(chunks, queryVector) {
  const list = Array.isArray(chunks) ? chunks : [];
  if (!list.length) return [];
  assertSameDimensions(queryVector, list[0].vector);
  return list
    .map((c) => ({ c, score: cosine(queryVector, c.vector) }))
    .sort((a, b) => b.score - a.score);
}

export function selectPassages(ranked, config = RETRIEVAL) {
  const { minScore, passageScore, topK } = { ...RETRIEVAL, ...config };
  const best = ranked[0]?.score || 0;
  if (!ranked.length || best < minScore) {
    return { best, passages: [], refused: true, reason: REFUSAL_NO_MATCH };
  }
  const passages = ranked
    .slice(0, topK)
    .filter((s) => s.score >= passageScore)
    .map(({ c }) => ({ id: c.id, docName: c.docName, page: c.page, text: c.text }));
  if (!passages.length) return { best, passages: [], refused: true, reason: REFUSAL_NO_MATCH };
  return { best, passages, refused: false, reason: "" };
}
