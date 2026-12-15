'use client';

import { useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { CallSheet } from '@/lib/types';
import {
  cacheSheet,
  getLocalSheetsSnapshot,
  getServerLocalSheetsSnapshot,
  saveLocalSheetMeta,
  subscribeLocalSheets,
} from '@/lib/storage';
import { blankSheetInput } from '@/lib/defaults';

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export default function HomePage() {
  const router = useRouter();
  // Read the list from localStorage via an external store: the server/first
  // paint snapshot is empty (no hydration gap), then it swaps to real data.
  const sheets = useSyncExternalStore(
    subscribeLocalSheets,
    getLocalSheetsSnapshot,
    getServerLocalSheetsSnapshot
  );
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function createSheet() {
    setCreating(true);
    setError(null);
    try {
      const res = await fetch('/api/sheets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(blankSheetInput()),
      });
      if (!res.ok) throw new Error('Could not create the call sheet.');
      const { id } = (await res.json()) as { id: string };

      // Pull the created sheet so it appears in the local list immediately.
      const getRes = await fetch(`/api/sheets/${id}`);
      if (getRes.ok) {
        const sheet = (await getRes.json()) as CallSheet;
        cacheSheet(sheet);
        saveLocalSheetMeta(sheet);
      }
      router.push(`/edit/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
      setCreating(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-md px-4 py-8 sm:py-12 lg:max-w-5xl">
      <header className="mb-6 flex flex-col gap-4 sm:mb-8 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Call sheets</h1>
          <p className="mt-1 text-muted">Where to be and when.</p>
        </div>

        <button
          type="button"
          onClick={createSheet}
          disabled={creating}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-4 text-lg font-semibold text-white shadow-sm transition active:scale-[0.99] hover:bg-accent-strong disabled:opacity-60 lg:w-auto lg:shrink-0 lg:px-6 lg:py-3.5 lg:text-base"
        >
          {creating ? 'Creating…' : '+ New call sheet'}
        </button>
      </header>

      {error && (
        <p className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-danger" role="alert">
          {error}
        </p>
      )}

      <section className="mt-8">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
          My call sheets
        </h2>

        {sheets.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface px-5 py-10 text-center">
            <p className="text-lg font-medium">No call sheets yet</p>
            <p className="mt-1 text-muted">
              Create your first one to get started.
            </p>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {sheets.map((s) => (
              <li
                key={s.id}
                className="rounded-xl border border-border bg-surface shadow-sm"
              >
                <div className="flex items-stretch">
                  <Link
                    href={`/edit/${s.id}`}
                    className="flex min-h-[44px] flex-1 flex-col justify-center gap-0.5 px-5 py-4"
                  >
                    <span className="text-lg font-semibold">
                      {s.title || 'Untitled call sheet'}
                    </span>
                    <span className="text-sm text-muted">
                      Last edited {relativeTime(s.updatedAt)}
                    </span>
                  </Link>
                  <Link
                    href={`/s/${s.id}`}
                    className="flex min-h-[44px] items-center border-l border-border px-5 font-semibold text-accent"
                  >
                    View
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
