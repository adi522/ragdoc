// Runs the real pipeline over a labelled question set and prints the numbers the
// README quotes. Needs GEMINI_API_KEY. No server, no browser: same lib code as the app.
import fs from "node:fs";
import path from "node:path";
import { embedTexts, answerFrom } from "../lib/gemini.js";
import { rankChunks } from "../lib/retrieval.js";
import { verifyCitations } from "../lib/citations.js";
import { deriveAnswer } from "../lib/answerState.js";

const here = path.dirname(new URL(import.meta.url).pathname);
const samples = JSON.parse(fs.readFileSync(path.join(here, "../public/samples.json"), "utf8"));
const questions = JSON.parse(fs.readFileSync(path.join(here, "questions.json"), "utf8"));

const chunks = [];
for (const doc of samples.docs) {
  doc.chunks.forEach((c, i) => {
    chunks.push({
      id: `${doc.id}:${i}`,
      docId: doc.id,
      docName: doc.name,
      page: c.page,
      text: c.text,
      vector: Float32Array.from(c.vector),
    });
  });
}

// The labels must match the documents, or the numbers are meaningless.
for (const q of questions) {
  if (!q.expectDoc) continue;
  const hit = chunks.find((c) => c.docId === q.expectDoc && c.page === q.expectPage);
  if (!hit || !hit.text.includes(q.anchor)) {
    throw new Error(`Label check failed for ${q.id}: "${q.anchor}" not on ${q.expectDoc} page ${q.expectPage}`);
  }
}

const TOP_K = 5;
const rows = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Free-tier Gemini allows 15 generate requests per minute; a 20-question run
// trips it. Wait a minute and retry rather than recording a false refusal.
async function answerWithQuotaWait(question, passages) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await answerFrom(question, passages);
    } catch (e) {
      const quota = /quota|rate limit|429/i.test(e.message || "");
      if (!quota || attempt === 2) throw e;
      console.log(`  rate limited, waiting 60s before retrying ${question.slice(0, 40)}...`);
      await sleep(60000);
    }
  }
}
for (const q of questions) {
  const [qv] = await embedTexts([q.question], "query");
  const ranked = rankChunks(chunks, Float32Array.from(qv));
  const best = ranked[0]?.score ?? 0;
  const top = ranked.slice(0, TOP_K).map(({ c, score }) => ({ id: c.id, docName: c.docName, page: c.page, text: c.text, score }));
  const passages = top.map(({ id, docName, page, text }) => ({ id, docName, page, text }));

  const retrievedPages = top.map((p) => `${p.docName.split(" — ")[0]}:${p.page}`);
  const recalled = q.expectDoc ? top.some((p) => p.page === q.expectPage && p.id.startsWith(q.expectDoc)) : null;

  let model = null;
  try {
    model = await answerWithQuotaWait(q.question, passages);
  } catch (e) {
    model = { error: e.message };
  }
  await sleep(1200);
  const offered = model?.citations || [];
  const verified = verifyCitations(offered, passages);
  const derived = deriveAnswer(model, passages);

  rows.push({
    id: q.id,
    question: q.question,
    expect: q.expectDoc ? `${q.expectPage}` : "none",
    best: Number(best.toFixed(3)),
    recalled,
    offered: offered.length,
    verified: verified.length,
    modelAnswerable: model?.answerable ?? null,
    shown: derived.answerable ? "answered" : "refused",
    error: model?.error || null,
    retrievedPages,
  });
}

const errored = rows.filter((r) => r.error);
const usable = rows.filter((r) => !r.error);
const answerable = usable.filter((r) => questions.find((q) => q.id === r.id).expectDoc);
const unanswerable = usable.filter((r) => !questions.find((q) => q.id === r.id).expectDoc);

const recallAt5 = answerable.filter((r) => r.recalled).length / answerable.length;
const offeredTotal = usable.reduce((n, r) => n + r.offered, 0);
const verifiedTotal = usable.reduce((n, r) => n + r.verified, 0);

console.log("\nPER QUESTION");
for (const r of rows) {
  console.log(
    `${r.id}  best=${r.best.toFixed(3)}  recall@5=${r.recalled === null ? "  -" : String(r.recalled).padEnd(5)}  ` +
      `citations ${r.verified}/${r.offered} verified  shown=${r.shown.padEnd(8)} ${r.error ? "ERR " + r.error : ""}`
  );
}

console.log(`\nretrieval recall@5 (answerable questions): ${(recallAt5 * 100).toFixed(0)}% (${answerable.filter((r) => r.recalled).length}/${answerable.length})`);
console.log(`citations: ${verifiedTotal}/${offeredTotal} of the quotes the model offered survived verification`);

console.log("\nTHRESHOLD SWEEP (gate = best score; answered also needs a verified citation)");
console.log("minScore  answered  falseRefusals  falseAnswers(gate leak)");
for (const t of [0.15, 0.2, 0.22, 0.25, 0.3, 0.35, 0.4, 0.45]) {
  const fr = answerable.filter((r) => !(r.best >= t && r.shown === "answered")).length;
  const fa = unanswerable.filter((r) => r.best >= t).length;
  console.log(`${t.toFixed(2)}      ${String(usable.filter((r) => r.best >= t && r.shown === "answered").length).padEnd(8)}  ${String(fr).padEnd(13)}  ${fa}`);
}

console.log(`\napi errors (excluded from the numbers above): ${errored.length}${errored.length ? " - " + errored.map((r) => r.id).join(", ") : ""}`);
