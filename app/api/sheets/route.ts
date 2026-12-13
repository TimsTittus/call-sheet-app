import { NextResponse } from 'next/server';
import { nanoid } from 'nanoid';
import { writeSheet } from '@/lib/store';
import type { CallSheet, CallSheetInput } from '@/lib/types';

// POST /api/sheets
// body = CallSheet without id/createdAt/updatedAt/version.
// Generates an 8-char id, stores the sheet, returns { id }.
export async function POST(req: Request) {
  let input: CallSheetInput;
  try {
    input = (await req.json()) as CallSheetInput;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const now = Date.now();
  const id = nanoid(8);

  const sheet: CallSheet = {
    id,
    version: 1,
    shoot: input.shoot,
    scenes: input.scenes ?? [],
    cast: input.cast ?? [],
    dailyReport: input.dailyReport,
    createdAt: now,
    updatedAt: now,
  };

  await writeSheet(sheet);

  return NextResponse.json({ id }, { status: 201 });
}
