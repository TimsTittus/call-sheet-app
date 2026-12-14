import { connection, NextResponse } from 'next/server';
import { isAiEnabled } from '@/lib/ai';

// GET /api/ai/status — lets the client hide the AI import panel when no key is
// set. Leaks only a boolean, never the key itself.
export async function GET() {
  // Wait for a real request before reading the environment. Without this,
  // Cache Components prerenders this handler at build time and bakes the
  // answer in, so adding or removing GROQ_API_KEY would not take effect
  // until the next build.
  await connection();
  return NextResponse.json({ enabled: isAiEnabled() });
}
