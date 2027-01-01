import test from "node:test";
import assert from "node:assert/strict";
import { deriveAnswer, REFUSAL_TEXT } from "../lib/answerState.js";

const passages = [
  { id: "p1", docName: "Policy", page: 2, text: "The nightly cap for a domestic metro is ₹9,000." },
];
const quote = "The nightly cap for a domestic metro is ₹9,000";

test("an answer with a verified quote is shown as an answer", () => {
  const out = deriveAnswer(
    { answerable: true, answer: "Metro stays are capped at ₹9,000 a night.", citations: [{ id: "p1", quote }] },
    passages
  );
  assert.equal(out.answerable, true);
  assert.equal(out.citations.length, 1);
  assert.match(out.text, /₹9,000/);
});

test("an answerable reply whose quote is invented becomes a refusal", () => {
  const out = deriveAnswer(
    { answerable: true, answer: "Metro stays are capped at ₹12,000.", citations: [{ id: "p1", quote: "capped at ₹12,000" }] },
    passages
  );
  assert.equal(out.answerable, false);
  assert.equal(out.text, REFUSAL_TEXT);
  assert.deepEqual(out.citations, []);
});

test("an answerable reply with no citations at all becomes a refusal", () => {
  const out = deriveAnswer({ answerable: true, answer: "Yes, ₹9,000.", citations: [] }, passages);
  assert.equal(out.answerable, false);
  assert.equal(out.text, REFUSAL_TEXT);
});

test("the model's own refusal sentence is kept when it says it cannot answer", () => {
  const out = deriveAnswer(
    { answerable: false, answer: "The documents do not cover the sensor price.", citations: [] },
    passages
  );
  assert.equal(out.answerable, false);
  assert.match(out.text, /do not cover/);
  assert.deepEqual(out.citations, []);
});
