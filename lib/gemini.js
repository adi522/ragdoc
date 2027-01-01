const BASE = "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_EMBED_MODEL = "models/gemini-embedding-001";
const DEFAULT_CHAT_MODEL = "models/gemini-3.5-flash-lite";
export const EMBED_DIMENSIONS = 768;

export function modelNames() {
  return {
    embed: process.env.EMBED_MODEL || DEFAULT_EMBED_MODEL,
    chat: process.env.CHAT_MODEL || DEFAULT_CHAT_MODEL,
  };
}

function apiKey() {
  const k = process.env.GEMINI_API_KEY;
  if (!k) throw new Error("GEMINI_API_KEY is not configured");
  return k;
}

const RETRY_STATUS = new Set([408, 409, 425, 429, 500, 502, 503, 504]);
const MAX_RETRIES = 3;

function sleepMs(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export function backoffDelay(attempt, retryAfterSeconds) {
  const hinted = Number(retryAfterSeconds);
  if (Number.isFinite(hinted) && hinted > 0) return Math.min(hinted * 1000, 8000);
  return Math.min(500 * 2 ** attempt, 8000);
}

export async function postJson(url, body, opts = {}) {
  const {
    retries = MAX_RETRIES,
    sleep = sleepMs,
    fetchImpl = (...args) => fetch(...args),
    headers = {},
  } = opts;
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    let res;
    try {
      res = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey(), ...headers },
        body: JSON.stringify(body),
      });
    } catch (e) {
      lastError = new Error(`Network error talking to Gemini: ${e.message}`);
      if (attempt === retries) throw lastError;
      await sleep(backoffDelay(attempt));
      continue;
    }
    const json = await res.json().catch(() => ({}));
    if (res.ok) return json;
    const message = json?.error?.message || `Gemini request failed (${res.status})`;
    lastError = Object.assign(new Error(message), { status: res.status });
    if (!RETRY_STATUS.has(res.status) || attempt === retries) throw lastError;
    await sleep(backoffDelay(attempt, res.headers?.get?.("retry-after")));
  }
  throw lastError;
}

export async function embedTexts(texts, kind = "document", opts = {}) {
  const { embed } = modelNames();
  const taskType = kind === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT";
  const out = [];
  for (let i = 0; i < texts.length; i += 16) {
    const batch = texts.slice(i, i + 16);
    const json = await postJson(
      `${BASE}/${embed}:batchEmbedContents`,
      {
        requests: batch.map((t) => ({
          model: embed,
          content: { parts: [{ text: t }] },
          taskType,
          outputDimensionality: EMBED_DIMENSIONS,
        })),
      },
      opts
    );
    for (const e of json.embeddings || []) out.push(e.values);
  }
  return out;
}

const ANSWER_SCHEMA = {
  type: "object",
  properties: {
    answerable: { type: "boolean" },
    answer: { type: "string" },
    citations: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "string" }, quote: { type: "string" } },
        required: ["id", "quote"],
      },
    },
  },
  required: ["answerable", "answer", "citations"],
};

export function buildPrompt(question, passages) {
  const list = passages
    .map((p) => `[${p.id}] (${p.docName}, page ${p.page})\n${p.text}`)
    .join("\n\n");

  return `You answer a question using ONLY the passages below. The passages come from the user's own PDF documents.

Rules:
1. If the passages do not contain the answer, set "answerable" to false and say plainly, in one sentence, that the documents do not cover it. Do not guess. Do not use outside knowledge. Do not give a partial or related answer instead.
2. If they do contain the answer, answer in at most three sentences of plain language.
3. In "citations" list only the passages you actually used. "quote" must be copied word for word from that passage and be at most 30 words. Use the passage id exactly as written in brackets.

Passages:
${list}

Question: ${question}`;
}

export async function answerFrom(question, passages, opts = {}) {
  const { chat } = modelNames();
  const json = await postJson(
    `${BASE}/${chat}:generateContent`,
    {
      contents: [{ role: "user", parts: [{ text: buildPrompt(question, passages) }] }],
      generationConfig: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: ANSWER_SCHEMA,
      },
    },
    opts
  );
  const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("The model returned an unreadable answer");
  }
  return {
    answerable: Boolean(parsed.answerable),
    answer: String(parsed.answer || "").trim(),
    citations: Array.isArray(parsed.citations)
      ? parsed.citations.filter((c) => c && c.id && c.quote).slice(0, 4)
      : [],
  };
}
