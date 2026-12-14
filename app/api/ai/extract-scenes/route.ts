import { NextRequest, NextResponse } from "next/server";
import { llmCall, isAiEnabled } from "@/lib/ai";
import { parseExtraction, type SceneNumberContext } from "@/lib/scene-extraction";

// Cache Components (next.config.ts) uses the default Node.js runtime and does
// not support the `runtime` route segment config, so it is intentionally omitted.
export const maxDuration = 30; // must exceed the 20s llmCall timeout

export async function POST(req: NextRequest) {
  if (!isAiEnabled())
    return NextResponse.json({ error: "AI import is not configured." }, { status: 503 });

  let text = "";
  let recentScenes: SceneNumberContext[] = [];
  try {
    const body = await req.json();
    text = (body?.text ?? "").toString().trim();
    if (Array.isArray(body?.recentScenes)) {
      recentScenes = body.recentScenes
        .filter((s: unknown): s is { number: string } =>
          !!s && typeof (s as { number?: unknown }).number === "string")
        .map((s: { number: string }) => ({ number: s.number }))
        .slice(-30);
    }
  } catch {}

  if (!text) return NextResponse.json({ error: "Paste some scene notes first." }, { status: 400 });
  if (text.length > 8000) return NextResponse.json({ error: "Too long — trim to ~8000 characters." }, { status: 400 });

  try {
    const raw = await llmCall(text, recentScenes);
    const scenes = parseExtraction(raw);
    return NextResponse.json({ scenes });
  } catch {
    return NextResponse.json({ error: "Could not read those notes. Edit them and try again." }, { status: 502 });
  }
}
