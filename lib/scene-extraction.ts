import { z } from "zod";

export const maxExtractedScenes = 50;

// Context sent to the model is numbers ONLY — never descriptions/times —
// so it continues numbering without copying old scene content.
export interface SceneNumberContext { number: string }

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const schema = z.object({
  scenes: z.array(z.object({
    number: z.string(),
    description: z.string(),
    time: z.string(),
  })),
});
export type ExtractedScene = z.infer<typeof schema>["scenes"][number];

export function parseExtraction(raw: string): ExtractedScene[] {
  const text = (raw ?? "").trim();
  let data: unknown = null;
  try {
    data = JSON.parse(text);
  } catch {
    const a = text.indexOf("{"), b = text.lastIndexOf("}");
    if (a !== -1 && b > a) { try { data = JSON.parse(text.slice(a, b + 1)); } catch {} }
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new Error("Model did not return valid scene JSON");
  return parsed.data.scenes.slice(0, maxExtractedScenes).map((s) => ({
    number: s.number.trim(),
    description: s.description.trim(),
    time: TIME_RE.test(s.time.trim()) ? s.time.trim() : "",
  }));
}
