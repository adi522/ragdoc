import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { extractText, getDocumentProxy } from "unpdf";
import { chunkPages } from "@/lib/chunk";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 4_000_000;

export async function POST(req) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  let form;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Could not read the upload." }, { status: 400 });
  }
  const file = form.get("file");
  if (!file || typeof file === "string") {
    return NextResponse.json({ error: "No PDF was attached." }, { status: 400 });
  }
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf.byteLength > MAX_BYTES) {
    return NextResponse.json({ error: "That PDF is larger than 4 MB. Try a smaller file." }, { status: 413 });
  }

  try {
    const pdf = await getDocumentProxy(buf);
    const { totalPages, text } = await extractText(pdf, { mergePages: false });
    const pages = text.map((t, i) => ({ page: i + 1, text: t }));
    const chunks = chunkPages(pages);
    if (!chunks.length) {
      return NextResponse.json(
        { error: "No selectable text found in that PDF. Scanned PDFs need OCR first." },
        { status: 422 }
      );
    }
    const docName = (file.name || "document.pdf").replace(/\.pdf$/i, "").slice(0, 80);
    return NextResponse.json({ docName, totalPages, chunks });
  } catch (e) {
    return NextResponse.json({ error: `Could not read that PDF: ${e.message}` }, { status: 422 });
  }
}
