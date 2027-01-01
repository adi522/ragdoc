import test from "node:test";
import assert from "node:assert/strict";
import { postJson, backoffDelay, modelNames, buildPrompt } from "../lib/gemini.js";

process.env.GEMINI_API_KEY = "test-key";

function response(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    headers: { get: (k) => headers[k.toLowerCase()] ?? null },
  };
}

const noSleep = async () => {};

test("a 429 is retried and the retry succeeds", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) return response(429, { error: { message: "quota" } });
    return response(200, { ok: true });
  };
  const out = await postJson("https://example.test", {}, { fetchImpl, sleep: noSleep });
  assert.deepEqual(out, { ok: true });
  assert.equal(calls, 2);
});

test("a 503 is retried up to the limit then throws", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return response(503, { error: { message: "overloaded" } });
  };
  await assert.rejects(() => postJson("https://example.test", {}, { fetchImpl, sleep: noSleep, retries: 2 }), /overloaded/);
  assert.equal(calls, 3);
});

test("a 400 is not retried", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return response(400, { error: { message: "bad request" } });
  };
  await assert.rejects(() => postJson("https://example.test", {}, { fetchImpl, sleep: noSleep }), /bad request/);
  assert.equal(calls, 1);
});

test("a network error is retried", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls < 3) throw new Error("ECONNRESET");
    return response(200, { ok: true });
  };
  const out = await postJson("https://example.test", {}, { fetchImpl, sleep: noSleep });
  assert.deepEqual(out, { ok: true });
  assert.equal(calls, 3);
});

test("backoff grows and honours retry-after, capped", () => {
  assert.equal(backoffDelay(0), 500);
  assert.equal(backoffDelay(1), 1000);
  assert.equal(backoffDelay(10), 8000);
  assert.equal(backoffDelay(0, 3), 3000);
});

test("model names come from the environment with defaults", () => {
  const before = { ...process.env };
  delete process.env.EMBED_MODEL;
  delete process.env.CHAT_MODEL;
  assert.deepEqual(modelNames(), {
    embed: "models/gemini-embedding-001",
    chat: "models/gemini-3.5-flash-lite",
  });
  process.env.CHAT_MODEL = "models/custom";
  assert.equal(modelNames().chat, "models/custom");
  process.env = before;
});

test("the prompt carries every passage id and the question", () => {
  const prompt = buildPrompt("What is the cap?", [
    { id: "p1", docName: "Policy", page: 2, text: "Cap is ₹9,000." },
  ]);
  assert.match(prompt, /\[p1\] \(Policy, page 2\)/);
  assert.match(prompt, /Question: What is the cap\?/);
});
