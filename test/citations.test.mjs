import test from "node:test";
import assert from "node:assert/strict";
import { isQuoteFromPassage, verifyCitations, normalize } from "../lib/citations.js";

const passage = {
  id: "d1:3",
  docName: "Policy",
  page: 2,
  text: "The nightly cap for a domestic metro is ₹9,000 and for other cities ₹6,500. Receipts are required.",
};

test("an exact quote from the passage is accepted", () => {
  assert.equal(isQuoteFromPassage("The nightly cap for a domestic metro is ₹9,000", passage.text), true);
});

test("whitespace, case and curly punctuation do not break a real quote", () => {
  const q = "the NIGHTLY   cap for a domestic metro is \u20b99,000";
  assert.equal(isQuoteFromPassage(q, passage.text), true);
});

test("a fabricated quote is rejected", () => {
  assert.equal(isQuoteFromPassage("The nightly cap for a domestic metro is ₹12,000", passage.text), false);
});

test("a quote too short to verify is rejected", () => {
  assert.equal(isQuoteFromPassage("₹9,000", passage.text), false);
});

test("a quote that only appears when two passages are glued together is rejected", () => {
  const glued = "Receipts are required. The nightly cap for a domestic metro is ₹9,000";
  assert.equal(isQuoteFromPassage(glued, passage.text), false);
});

test("citations pointing at an unknown passage id are dropped, never re-homed", () => {
  const out = verifyCitations(
    [{ id: "not-a-passage", quote: "The nightly cap for a domestic metro is ₹9,000" }],
    [passage]
  );
  assert.deepEqual(out, []);
});

test("a valid citation carries the real doc name and page", () => {
  const out = verifyCitations([{ id: "d1:3", quote: "Receipts are required" }], [passage]);
  assert.equal(out.length, 1);
  assert.equal(out[0].page, 2);
  assert.equal(out[0].docName, "Policy");
});

test("duplicate citations for the same passage and quote collapse to one", () => {
  const q = "The nightly cap for a domestic metro is ₹9,000";
  const out = verifyCitations([{ id: "d1:3", quote: q }, { id: "d1:3", quote: ` ${q} ` }], [passage]);
  assert.equal(out.length, 1);
});

test("normalize folds unicode dashes and quotes", () => {
  assert.equal(normalize("a\u2013b \u201csee\u201d"), 'a-b "see"');
});
