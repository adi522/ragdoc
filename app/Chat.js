"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import { openStore, getAll, putMany, deleteChunksOf, deleteOne, clearAll } from "@/lib/idb";
import { rankChunks, selectPassages, RETRIEVAL } from "@/lib/retrieval";
import { deriveAnswer } from "@/lib/answerState";



function AccountMenu({ user }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const initial = (user.name || user.email || "?").trim().charAt(0).toUpperCase();

  return (
    <div className="who" ref={wrapRef}>
      <button
        type="button"
        className="avatar-btn"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {user.image ? (
          <img src={user.image} alt="" className="avatar" />
        ) : (
          <span className="avatar avatar-fallback">{initial}</span>
        )}
      </button>
      {open ? (
        <div className="menu" role="menu" aria-label="Account">
          <div className="menu-head">
            <p className="menu-name">{user.name || "Signed in"}</p>
            <p className="menu-email">{user.email}</p>
          </div>
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => signOut({ callbackUrl: "/" })}
          >
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}

export default function Chat({ user }) {
  const [docs, setDocs] = useState([]);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [ready, setReady] = useState(false);

  const dbRef = useRef(null);
  const chunksRef = useRef([]);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);

  const refreshChunks = useCallback(async () => {
    chunksRef.current = await getAll(dbRef.current, "chunks");
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const db = await openStore(user.email || "local");
        dbRef.current = db;
        let list = await getAll(db, "docs");
        if (list.length === 0) {
          setStatus("Loading the three sample documents...");
          const res = await fetch("/samples.json");
          if (res.ok) {
            const data = await res.json();
            for (const doc of data.docs) {
              await putMany(
                db,
                "chunks",
                doc.chunks.map((c) => ({
                  id: `${doc.id}:${c.id}`,
                  docId: doc.id,
                  docName: doc.name,
                  page: c.page,
                  text: c.text,
                  vector: Float32Array.from(c.vector),
                }))
              );
            }
            await putMany(
              db,
              "docs",
              data.docs.map((d) => ({
                id: d.id,
                name: d.name,
                pages: d.pages,
                chunkCount: d.chunks.length,
              }))
            );
            list = await getAll(db, "docs");
          }
        }
        if (cancelled) return;
        setDocs(list);
        await refreshChunks();
        setStatus("");
        setReady(true);
      } catch (e) {
        setStatus(`Could not open local storage: ${e.message}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user.email, refreshChunks]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  async function handleFiles(event) {
    const files = Array.from(event.target.files || []).filter(
      (f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name)
    );
    event.target.value = "";
    if (!files.length || !dbRef.current) return;
    setBusy(true);
    for (const file of files) {
      try {
        setStatus(`Reading ${file.name}...`);
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/extract", { method: "POST", body: form });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Could not read that PDF");

        setStatus(`Embedding ${data.chunks.length} passages from ${data.docName}...`);
        const vectors = [];
        for (let i = 0; i < data.chunks.length; i += 16) {
          const batch = data.chunks.slice(i, i + 16);
          const er = await fetch("/api/embed", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ texts: batch.map((c) => c.text), kind: "document" }),
          });
          const ej = await er.json().catch(() => ({}));
          if (!er.ok) throw new Error(ej.error || "Embedding failed");
          vectors.push(...ej.vectors);
        }

        const docId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const rows = data.chunks.map((c, i) => ({
          id: `${docId}:${i}`,
          docId,
          docName: data.docName,
          page: c.page,
          text: c.text,
          vector: Float32Array.from(vectors[i]),
        }));
        await putMany(dbRef.current, "chunks", rows);
        await putMany(dbRef.current, "docs", [
          { id: docId, name: data.docName, pages: data.totalPages, chunkCount: rows.length },
        ]);
        setStatus("");
      } catch (e) {
        setStatus(`${file.name}: ${e.message}`);
      }
    }
    setDocs(await getAll(dbRef.current, "docs"));
    await refreshChunks();
    setBusy(false);
  }

  async function removeDoc(doc) {
    if (!dbRef.current) return;
    await deleteChunksOf(dbRef.current, doc.id);
    await deleteOne(dbRef.current, "docs", doc.id);
    setDocs(await getAll(dbRef.current, "docs"));
    await refreshChunks();
  }

  async function wipe() {
    if (!dbRef.current) return;
    if (!window.confirm("Remove every document from this device?")) return;
    await clearAll(dbRef.current);
    setDocs([]);
    setMessages([]);
    await refreshChunks();
  }

  async function ask(question) {
    const q = question.trim();
    if (!q || busy || !dbRef.current) return;
    setInput("");
    setMessages((m) => [...m, { role: "q", text: q }]);
    setBusy(true);
    try {
      if (!chunksRef.current.length) {
        setMessages((m) => [
          ...m,
          {
            role: "a",
            answerable: false,
            text: "There are no documents loaded yet. Add a PDF first.",
            citations: [],
          },
        ]);
        return;
      }

      const er = await fetch("/api/embed", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ texts: [q], kind: "query" }),
      });
      const ej = await er.json().catch(() => ({}));
      if (!er.ok) throw new Error(ej.error || "Could not embed the question");
      const qv = Float32Array.from(ej.vectors[0]);

      const ranked = rankChunks(chunksRef.current, qv);
      const { best, passages, refused } = selectPassages(ranked, RETRIEVAL);

      if (refused) {
        setMessages((m) => [
          ...m,
          {
            role: "a",
            answerable: false,
            text: "I could not find anything in your documents that answers that.",
            citations: [],
            best,
          },
        ]);
        return;
      }

      const ar = await fetch("/api/answer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: q, passages }),
      });
      const aj = await ar.json().catch(() => ({}));
      if (!ar.ok) throw new Error(aj.error || "Could not answer that");

      const derived = deriveAnswer(aj, passages);

      setMessages((m) => [
        ...m,
        {
          role: "a",
          answerable: derived.answerable,
          text: derived.text,
          citations: derived.citations,
          best,
        },
      ]);
    } catch (e) {
      setMessages((m) => [...m, { role: "error", text: e.message }]);
    } finally {
      setBusy(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }

  const totalChunks = docs.reduce((n, d) => n + (d.chunkCount || 0), 0);

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h1>Chat with your documents</h1>
          <p className="sub">
            {docs.length} document{docs.length === 1 ? "" : "s"} · {totalChunks} passages indexed
            on this device
          </p>
        </div>
        <AccountMenu user={user} />
      </header>

      <section className="docs">
        <div className="doc-row">
          {docs.map((d) => (
            <span className="chip" key={d.id}>
              <span className="chip-name">{d.name}</span>
              <span className="chip-meta">{d.pages}p</span>
              <button
                className="chip-x"
                aria-label={`Remove ${d.name}`}
                onClick={() => removeDoc(d)}
                disabled={busy}
              >
                ×
              </button>
            </span>
          ))}
          <label className={`upload ${busy ? "disabled" : ""}`}>
            <input
              type="file"
              accept="application/pdf"
              multiple
              onChange={handleFiles}
              disabled={busy}
            />
            + Add PDF
          </label>
        </div>
        {status ? <p className="status">{status}</p> : null}
      </section>

      <main className="thread" ref={scrollRef}>
        {messages.length === 0 ? (
          <div className="empty">
            <p className="empty-title">Ask something about your documents.</p>
            <div className="suggestions">
              {[
                "What is the battery life at five minute sampling?",
                "What is the daily per diem in Pune?",
                "How long do I have to submit an expense claim?",
                "How much does the sensor cost?",
              ].map((s) => (
                <button key={s} className="suggestion" onClick={() => ask(s)} disabled={!ready || busy}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {messages.map((m, i) =>
          m.role === "q" ? (
            <div className="msg user" key={i}>
              {m.text}
            </div>
          ) : m.role === "error" ? (
            <div className="msg error" key={i}>
              {m.text}
            </div>
          ) : (
            <div className={`msg bot ${m.answerable ? "" : "refused"}`} key={i}>
              <p className="answer">{m.text}</p>
              {m.citations?.length ? (
                <div className="sources">
                  <span className="sources-label">Sources</span>
                  {m.citations.map((c, j) => (
                    <details className="source" key={j}>
                      <summary>
                        {c.docName} · page {c.page}
                      </summary>
                      <blockquote>{c.quote}</blockquote>
                      <p className="passage">{c.passage}</p>
                    </details>
                  ))}
                </div>
              ) : null}
            </div>
          )
        )}

        {busy ? <div className="msg bot typing">Searching your documents…</div> : null}
      </main>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
      >
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about your PDFs"
          enterKeyHint="send"
          disabled={busy}
        />
        <button type="submit" disabled={busy || !input.trim()}>
          Ask
        </button>
      </form>

      <footer className="foot">
        <p>
          <strong>What this does:</strong> splits your PDFs into passages, embeds them with Gemini,
          finds the closest passages to your question and answers only from those.
        </p>
        <p>
          <strong>What it does not do:</strong> it will not answer from general knowledge. If your
          documents do not cover something, it refuses instead of guessing. Scanned PDFs with no
          text layer will not work.
        </p>
        <p>
          <strong>Where your files live:</strong> the PDFs, the passages and the index stay in this
          browser (IndexedDB), keyed to {user.email}. Nothing is stored on a server; the only text
          that leaves is the passages needed to embed and to answer. Opening this on another device
          needs a fresh upload.
          {docs.length ? (
            <>
              {" "}
              <button className="link" onClick={wipe} disabled={busy}>
                Clear this device
              </button>
            </>
          ) : null}
        </p>
      </footer>
    </div>
  );
}
