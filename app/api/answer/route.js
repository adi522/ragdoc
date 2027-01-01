import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { answerFrom } from "@/lib/gemini";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const body = await req.json().catch(() => null);
  const question = String(body?.question || "").slice(0, 1000).trim();
  const passages = Array.isArray(body?.passages) ? body.passages.slice(0, 6) : [];
  if (!question) return NextResponse.json({ error: "Ask a question first." }, { status: 400 });
  if (!passages.length) return NextResponse.json({ error: "No passages to read." }, { status: 400 });

  const safe = passages.map((p) => ({
    id: String(p.id || "").slice(0, 40),
    docName: String(p.docName || "document").slice(0, 120),
    page: Number(p.page) || 0,
    text: String(p.text || "").slice(0, 6000),
  }));

  try {
    const result = await answerFrom(question, safe);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
