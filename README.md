# Chat with your documents

A retrieval-augmented chat over your own PDFs. Upload a PDF, ask a question, get an answer that cites the document and the page it came from. If the documents do not cover the question, it refuses instead of guessing.

Live: https://ragdoc-psi.vercel.app

## How it works

1. **Extract** (`app/api/extract`) - `unpdf` pulls the text layer out of the PDF, page by page. Scanned PDFs without a text layer are rejected with a clear message.
2. **Chunk** (`lib/chunk.js`) - each page is split into passages of about 650 words with 90 words of overlap. Chunking is per page, so every passage keeps a true page number.
3. **Embed** (`app/api/embed`) - Gemini `gemini-embedding-001`, 768 dimensions, `RETRIEVAL_DOCUMENT` for passages and `RETRIEVAL_QUERY` for questions.
4. **Store** (`lib/idb.js`) - vectors live in the browser in IndexedDB, one database per signed-in email. The server never stores a document or a vector, so one user's chunks cannot be reached by another user's request.
5. **Retrieve** (`lib/retrieval.js`) - cosine similarity over the stored vectors, top 5 above a floor.
6. **Answer** (`lib/gemini.js`, `lib/answerState.js`) - Gemini returns JSON: `answerable`, `answer`, and citations as `{id, quote}`. Every quote is checked as a substring of the passage it claims to come from. A quote that is not really there, or a citation pointing at a passage that was not retrieved, is dropped. An answer left with no verified citation is shown as a refusal.

## The refusal rule

Three things have to line up before an answer is shown:

- the best passage scores above the similarity floor (`minScore` in `lib/retrieval.js`),
- the model says the passages answer the question,
- at least one citation survives the substring check.

The similarity floor is only a cheap pre-filter. The eval below shows why: on this corpus, questions the documents cannot answer still score 0.6 or higher, so similarity alone cannot decide to refuse. The verified-citation rule is what makes the refusal real.

## Eval

`eval/questions.json` has 20 labelled questions: 15 answerable with a known document and page, 5 that the documents do not cover. `npm run eval` runs the same library code the app uses, against the same sample corpus, and prints per-question results, recall, citation validity and a threshold sweep. It needs `GEMINI_API_KEY`.

Latest run (Gemini `gemini-3.5-flash-lite`, 12 passages, 20 questions):

- retrieval recall@5 on answerable questions: **100% (15/15)**
- citations: **17/17** of the quotes the model offered were found in the passage they claimed
- answerable questions refused: **0/15**
- unanswerable questions answered: **0/5** (all five refused)
- best similarity score on the 5 unanswerable questions: 0.61 to 0.67, i.e. above every threshold tested. The similarity gate leaks; the model plus citation check is what refuses.

The full output is in `eval/results/last-run.txt`.

## Tests

```bash
npm test    # node --test, no install needed for the library tests
npm run lint
```

The tests cover the parts that decide whether an answer is shown: quote verification (fabricated quotes, wrong ids, glued passages, duplicate citations), cosine and dimension mismatch, the refusal decision, the one derived answer state, retry with backoff on 429/5xx, and chunking.

## Run locally

```bash
cp .env.example .env.local   # fill in the four values
npm install
npm run dev
```

`AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` come from a Google Cloud OAuth client. The redirect URI is `http://localhost:3000/api/auth/callback/google` locally and `https://<your-domain>/api/auth/callback/google` in production.

## Limits, honestly

- Tables and multi-column PDFs are flattened by the text extractor before chunking; row structure is lost.
- No reranking and no keyword/hybrid search. Retrieval is dense-only, top 5, with overlapping chunks not deduplicated.
- No streaming; the answer appears when the model finishes.
- The index is per browser. Another device means another upload.
- PDFs over 4 MB are rejected.
- The OAuth client is in Testing mode, so only accounts listed as test users on the Google consent screen can sign in.
