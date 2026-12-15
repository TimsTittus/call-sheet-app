import { NextRequest, NextResponse } from "next/server";
import { transcribe } from "ai";
import { groq, isAiEnabled } from "@/lib/ai";

// Cache Components (next.config.ts) uses the default Node.js runtime and does
// not support the `runtime` route segment config, so it is intentionally
// omitted — same as /api/ai/extract-scenes.
export const maxDuration = 30; // must exceed the 25s transcribe timeout

// Serverless request bodies are capped at ~4.5MB. The recorder is held to
// speech-grade mono (32kbps) and auto-stops at 90s, so a real clip lands well
// under 400KB; anything near this cap did not come from the mic button.
const MAX_BYTES = 4 * 1024 * 1024;

export async function POST(req: NextRequest) {
  if (!isAiEnabled())
    return NextResponse.json({ error: "Voice input is not configured." }, { status: 503 });

  let file: File | null = null;
  try {
    const form = await req.formData();
    const f = form.get("audio");
    if (f instanceof File) file = f;
  } catch {}

  if (!file) return NextResponse.json({ error: "No audio received. Try again." }, { status: 400 });
  if (file.size === 0)
    return NextResponse.json({ error: "Empty recording. Try again." }, { status: 400 });
  if (file.size > MAX_BYTES)
    return NextResponse.json(
      { error: "Recording too long — keep it under ~90 seconds." },
      { status: 413 },
    );

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    // The AI SDK detects the audio format from the bytes themselves and hands
    // Groq the matching file extension, so the upload's filename is not load-bearing.
    const { text } = await transcribe({
      model: groq.transcription("whisper-large-v3-turbo"),
      audio: bytes,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(25_000),
    });
    return NextResponse.json({ text: (text ?? "").trim() });
  } catch {
    return NextResponse.json(
      { error: "Could not transcribe that. Try again or type the notes." },
      { status: 502 },
    );
  }
}
