import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { embedTexts } from "@/lib/gemini";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const body = await req.json().catch(() => null);
  const texts = Array.isArray(body?.texts) ? body.texts : null;
  const kind = body?.kind === "query" ? "query" : "document";
  if (!texts || !texts.length) {
    return NextResponse.json({ error: "No text to embed." }, { status: 400 });
  }
  if (texts.length > 32) {
    return NextResponse.json({ error: "Too many passages in one request." }, { status: 413 });
  }
  const clean = texts.map((t) => String(t || "").slice(0, 12000));
  try {
    const vectors = await embedTexts(clean, kind);
    if (vectors.length !== clean.length) throw new Error("Embedding count mismatch");
    return NextResponse.json({ vectors });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
