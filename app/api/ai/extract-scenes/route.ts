import { NextRequest, NextResponse } from 'next/server';
import { generateText, Output } from 'ai';
import { z } from 'zod';
import { extractionModel, isAiEnabled } from '@/lib/ai';

export const maxDuration = 30;

/** 24-hour "HH:MM". The server is the source of truth for the time format. */
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const extractedScene = z.object({
  number: z.string(),
  description: z.string(),
  time: z.string(), // "HH:MM" or ""
});

// POST /api/ai/extract-scenes
// body = { text: string } — the only thing ever sent to the AI provider.
// Returns { scenes: { number, description, time }[] } for the user to review.
export async function POST(req: NextRequest) {
  if (!isAiEnabled())
    return NextResponse.json(
      { error: 'AI import is not configured.' },
      { status: 503 }
    );

  let text = '';
  try {
    ({ text } = await req.json());
  } catch {}
  text = (text ?? '').toString().trim();

  if (!text)
    return NextResponse.json(
      { error: 'Paste some scene notes first.' },
      { status: 400 }
    );
  if (text.length > 8000)
    return NextResponse.json(
      { error: 'Too long — trim to ~8000 characters.' },
      { status: 400 }
    );

  try {
    // Groq enables structured outputs (json_schema + constrained decoding) by
    // default, so the model is held to the schema as it decodes.
    const { output } = await generateText({
      model: extractionModel,
      output: Output.object({
        schema: z.object({ scenes: z.array(extractedScene) }),
      }),
      instructions:
        'You extract film shoot scenes from messy notes. Return one entry per scene. ' +
        'Convert any time to 24-hour "HH:MM". If a line has no time, use an empty string. ' +
        'Keep the scene number exactly as written (e.g. "2A"). Do not invent scenes or fields.',
      prompt: text,
    });

    // Re-validate on the server: never trust the model's time format.
    const scenes = output.scenes.map((s) => ({
      number: (s.number ?? '').trim(),
      description: (s.description ?? '').trim(),
      time: TIME_RE.test((s.time ?? '').trim()) ? s.time.trim() : '',
    }));

    return NextResponse.json({ scenes });
  } catch {
    return NextResponse.json(
      { error: 'Could not read those notes. Edit them and try again.' },
      { status: 502 }
    );
  }
}
