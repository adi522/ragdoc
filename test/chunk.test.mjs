import test from "node:test";
import assert from "node:assert/strict";
import { chunkPages } from "../lib/chunk.js";

const words = (n) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");

test("a short page becomes one chunk that keeps its page number", () => {
  const out = chunkPages([{ page: 7, text: words(120) }]);
  assert.equal(out.length, 1);
  assert.equal(out[0].page, 7);
});

test("a long page splits with the configured overlap", () => {
  const out = chunkPages([{ page: 1, text: words(1400) }]);
  assert.equal(out.length, 3);
  const first = out[0].text.split(" ");
  const second = out[1].text.split(" ");
  assert.equal(first[first.length - 1], second[89]);
});

test("pages with almost no text are skipped", () => {
  assert.deepEqual(chunkPages([{ page: 1, text: "short page" }]), []);
});
