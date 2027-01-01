import test from "node:test";
import assert from "node:assert/strict";
import { cosine, rankChunks, selectPassages, RETRIEVAL } from "../lib/retrieval.js";

const v = (...xs) => Float32Array.from(xs);
const chunks = [
  { id: "a", docName: "A", page: 1, text: "alpha", vector: v(1, 0, 0) },
  { id: "b", docName: "B", page: 2, text: "beta", vector: v(0.9, 0.1, 0) },
  { id: "c", docName: "C", page: 3, text: "gamma", vector: v(0, 1, 0) },
];

test("cosine of identical vectors is 1", () => {
  assert.equal(cosine(v(1, 2, 3), v(1, 2, 3)).toFixed(6), "1.000000");
});

test("a vector size mismatch throws instead of returning NaN", () => {
  assert.throws(() => cosine(v(1, 0), v(1, 0, 0)), /Vector size mismatch/);
});

test("rankChunks sorts best first", () => {
  const ranked = rankChunks(chunks, v(1, 0, 0));
  assert.deepEqual(ranked.map((r) => r.c.id), ["a", "b", "c"]);
});

test("rankChunks refuses to score when the stored index is a different size", () => {
  assert.throws(() => rankChunks([{ ...chunks[0], vector: v(1, 0) }], v(1, 0, 0)), /Vector size mismatch/);
});

test("nothing above the floor means a refusal, with no passages", () => {
  const ranked = rankChunks(chunks, v(0, 0, 1));
  const out = selectPassages(ranked, { minScore: 0.9, passageScore: 0.22, topK: 5 });
  assert.equal(out.refused, true);
  assert.deepEqual(out.passages, []);
});

test("a match above the floor returns the top k passages", () => {
  const ranked = rankChunks(chunks, v(1, 0, 0));
  const out = selectPassages(ranked, { minScore: 0.3, passageScore: 0.22, topK: 2 });
  assert.equal(out.refused, false);
  assert.deepEqual(out.passages.map((p) => p.id), ["a", "b"]);
});

test("no chunks at all is a refusal, not a crash", () => {
  const out = selectPassages([], RETRIEVAL);
  assert.equal(out.refused, true);
  assert.equal(out.best, 0);
});
