import { NextResponse } from 'next/server';
import { deleteSheet, readSheet, writeSheet } from '@/lib/store';
import type { CallSheet } from '@/lib/types';

// GET /api/sheets/[id] → the CallSheet, or 404.
// NOTE (Next 15+): params is a Promise and must be awaited.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const sheet = await readSheet(id);

  if (!sheet) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  return NextResponse.json(sheet);
}

// PUT /api/sheets/[id] → merges body into the stored sheet, bumps version,
// updates updatedAt, returns the updated sheet, or 404.
export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const existing = await readSheet(id);

  if (!existing) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  let body: Partial<CallSheet>;
  try {
    body = (await req.json()) as Partial<CallSheet>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const updated: CallSheet = {
    ...existing,
    ...body,
    // Server-managed fields can never be overwritten by the client.
    id: existing.id,
    version: existing.version + 1,
    createdAt: existing.createdAt,
    updatedAt: Date.now(),
  };

  await writeSheet(updated);

  return NextResponse.json(updated);
}

// DELETE /api/sheets/[id] → removes the sheet, then 204 No Content.
// Idempotent on purpose: a sheet that is already gone still answers 204, so a
// retry after a dropped response doesn't show the user a spurious failure.
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  await deleteSheet(id);

  return new NextResponse(null, { status: 204 });
}
