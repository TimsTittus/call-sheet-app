'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import type { CallSheet, DailyReportRow } from '@/lib/types';
import { cacheSheet, getCachedSheet } from '@/lib/storage';
import { downloadCsv, slugify, toCsv, type CsvCell } from '@/lib/csv';
import { ReportSkeleton } from '@/app/_components/skeletons';
import { EmptyState, StatusScreen } from '@/app/_components/status-screen';

type LoadStatus = 'loading' | 'ready' | 'notfound' | 'offline';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{1,2}):(\d{2})$/;

/** "2026-12-13" → "Sunday, December 13, 2026" (raw string if unparseable). */
function formatDate(iso: string): string {
  const m = DATE_RE.exec(iso.trim());
  if (!m) return iso;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

/** "08:00" → "8:00 AM" (raw string if unparseable/empty). */
function formatTime(hhmm: string): string {
  const m = TIME_RE.exec(hhmm.trim());
  if (!m) return hhmm;
  let h = Number(m[1]);
  const min = m[2];
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return `${h}:${min} ${ampm}`;
}

const COLUMNS = [
  'Scene',
  'Description',
  'Artists',
  'Shot no.',
  'OK takes',
  'Remarks',
] as const;

/** Stored sheets are plain JSON, so read the report defensively. */
function reportRows(sheet: CallSheet): DailyReportRow[] {
  return sheet.dailyReport?.rows ?? [];
}

function hardDiskNumber(sheet: CallSheet): string {
  return (sheet.dailyReport?.hardDiskNumber ?? '').trim();
}

function generalRemarks(sheet: CallSheet): string {
  return (sheet.dailyReport?.generalRemarks ?? '').trim();
}

/**
 * The exported spreadsheet: a short metadata block (including the media
 * number and the shoot date), then the report table, then general remarks.
 */
function buildReportCsv(sheet: CallSheet): string {
  const { shoot } = sheet;
  const grid: CsvCell[][] = [
    ['Daily Production Report'],
    ['Production', shoot.title],
    ['Date', shoot.date],
    ['Location', shoot.location],
    ['General call', shoot.generalCallTime],
    ['Hard disk / media no.', hardDiskNumber(sheet)],
    [],
    [...COLUMNS],
    ...reportRows(sheet).map((row): CsvCell[] => [
      row.sceneNumber,
      row.description,
      row.artists,
      row.shotNumber,
      row.okTakes ?? '',
      row.remarks ?? '',
    ]),
  ];

  const remarks = generalRemarks(sheet);
  if (remarks) grid.push([], ['General remarks', remarks]);

  return toCsv(grid);
}

export default function ReportClient({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  const [sheet, setSheet] = useState<CallSheet | null>(null);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [offline, setOffline] = useState(false);

  // Stale-while-revalidate, the same as the viewer: paint the cached copy
  // immediately, then refresh from the server; on a network failure keep the
  // cached copy and flag it, so the report still opens on set with no signal.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const cached = getCachedSheet(id);
      if (cached) {
        setSheet(cached);
        setStatus('ready');
      }

      try {
        const res = await fetch(`/api/sheets/${id}`);
        if (cancelled) return;
        if (res.ok) {
          const fresh = (await res.json()) as CallSheet;
          if (cancelled) return;
          setSheet(fresh);
          setStatus('ready');
          setOffline(false);
          cacheSheet(fresh);
        } else if (!cached) {
          setStatus('notfound');
        }
      } catch {
        if (cancelled) return;
        if (cached) setOffline(true);
        else setStatus('offline');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id]);

  function downloadReport() {
    if (!sheet) return;
    const date = sheet.shoot.date.trim() || 'undated';
    downloadCsv(
      `dpr-${slugify(sheet.shoot.title)}-${date}.csv`,
      buildReportCsv(sheet)
    );
  }

  function printReport() {
    if (typeof window !== 'undefined') window.print();
  }

  if (status === 'loading') {
    return <ReportSkeleton />;
  }

  if (status === 'offline') {
    return (
      <StatusScreen
        width="3xl"
        eyebrow="No connection"
        title="Not saved on this device"
        body="This report hasn't been opened on this phone yet, so there's no saved copy to read without a signal."
      >
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-accent px-5 font-semibold text-white active:scale-[0.99] hover:bg-accent-strong"
        >
          Try again
        </button>
      </StatusScreen>
    );
  }

  if (status === 'notfound' || !sheet) {
    return (
      <StatusScreen
        width="3xl"
        eyebrow="Not found"
        title="Report not found"
        body="That call sheet has been removed, or the link is wrong."
      />
    );
  }

  const { shoot } = sheet;
  const rows = reportRows(sheet);
  const mediaNumber = hardDiskNumber(sheet);
  const remarks = generalRemarks(sheet);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6">
      {/* Toolbar — screen only. */}
      <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/s/${id}`}
          className="inline-flex min-h-[44px] items-center font-semibold text-accent"
        >
          ← Call sheet
        </Link>
        <div className="flex w-full gap-2 sm:w-auto">
          <button
            type="button"
            onClick={downloadReport}
            className="min-h-[44px] flex-1 rounded-xl bg-accent px-5 font-semibold text-white active:scale-[0.99] hover:bg-accent-strong sm:flex-none"
          >
            Download CSV
          </button>
          <button
            type="button"
            onClick={printReport}
            className="min-h-[44px] flex-1 rounded-xl border border-border bg-surface px-5 font-semibold text-foreground active:scale-[0.99] sm:flex-none"
          >
            Print / Save as PDF
          </button>
        </div>
      </div>

      {offline && (
        <div
          role="status"
          className="no-print mb-4 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium text-muted"
        >
          Offline — showing saved copy
        </div>
      )}

      <article className="dpr rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-7">
        {/* Shoot header */}
        <header className="dpr-keep">
          <p className="text-xs font-semibold uppercase tracking-widest text-muted">
            Daily Production Report
          </p>
          <h1 className="mt-1 text-2xl font-bold leading-tight sm:text-3xl">
            {shoot.title || 'Untitled call sheet'}
          </h1>
          <dl className="mt-3 grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-3">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                Date
              </dt>
              <dd className="font-medium">
                {shoot.date ? formatDate(shoot.date) : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                Location
              </dt>
              <dd className="font-medium">{shoot.location || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                General call
              </dt>
              <dd className="font-medium tabular-nums">
                {shoot.generalCallTime ? formatTime(shoot.generalCallTime) : '—'}
              </dd>
            </div>
          </dl>
        </header>

        {/* Media number — the first thing an editor looks for. */}
        <section className="dpr-media dpr-keep mt-5 rounded-xl border-2 border-accent bg-accent/5 px-4 py-3">
          <p className="text-xs font-bold uppercase tracking-widest text-accent-strong">
            Hard disk / media no.
          </p>
          <p className="mt-0.5 break-words text-3xl font-bold tabular-nums">
            {mediaNumber || '—'}
          </p>
        </section>

        {/* Report rows */}
        <section className="mt-6">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
            Scenes shot{' '}
            <span className="font-normal tabular-nums">({rows.length})</span>
          </h2>

          {rows.length === 0 ? (
            <EmptyState
              title="No report rows yet"
              hint="Fill in the Daily report section of the editor — or pull the rows straight from the scene list."
            >
              <Link
                href={`/edit/${id}`}
                className="no-print inline-flex min-h-[44px] items-center font-semibold text-accent"
              >
                Open the editor →
              </Link>
            </EmptyState>
          ) : (
            <>
              {/* Table at sm and up (and always on paper). */}
              <div className="dpr-table-wrap hidden sm:block">
                <table className="dpr-table w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b-2 border-border">
                      {COLUMNS.map((col) => (
                        <th
                          key={col}
                          scope="col"
                          className="px-2 py-2 align-bottom text-xs font-bold uppercase tracking-wide text-muted"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id} className="border-b border-border">
                        <td className="px-2 py-2 align-top font-bold tabular-nums">
                          {row.sceneNumber || '—'}
                        </td>
                        <td className="px-2 py-2 align-top">
                          {row.description || '—'}
                        </td>
                        <td className="px-2 py-2 align-top">
                          {row.artists || '—'}
                        </td>
                        <td className="px-2 py-2 align-top tabular-nums">
                          {row.shotNumber || '—'}
                        </td>
                        <td className="px-2 py-2 align-top tabular-nums">
                          {row.okTakes ?? '—'}
                        </td>
                        <td className="px-2 py-2 align-top">
                          {row.remarks || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Stacked cards below sm. */}
              <ul className="dpr-cards flex flex-col gap-3 sm:hidden">
                {rows.map((row) => (
                  <li
                    key={row.id}
                    className="rounded-xl border border-border bg-background/60 p-4"
                  >
                    <div className="flex items-baseline gap-2">
                      <span className="inline-flex min-w-[2rem] items-center justify-center rounded-md border border-border bg-surface px-2 py-0.5 text-sm font-bold tabular-nums">
                        {row.sceneNumber || '—'}
                      </span>
                      {row.shotNumber && (
                        <span className="text-sm text-muted">
                          Shot {row.shotNumber}
                        </span>
                      )}
                      {typeof row.okTakes === 'number' && (
                        <span className="ml-auto text-sm font-semibold text-accent-strong tabular-nums">
                          {row.okTakes} OK
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 font-medium">
                      {row.description || 'Untitled scene'}
                    </p>
                    {row.artists && (
                      <p className="mt-1 text-sm">
                        <span className="text-muted">Artists: </span>
                        {row.artists}
                      </p>
                    )}
                    {row.remarks && (
                      <p className="mt-1 text-sm text-muted">{row.remarks}</p>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        {remarks && (
          <section className="dpr-keep mt-6 border-t border-border pt-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
              General remarks
            </h2>
            <p className="mt-1 whitespace-pre-wrap">{remarks}</p>
          </section>
        )}

        <footer className="mt-6 border-t border-border pt-3 text-xs text-muted">
          Call sheet v{sheet.version}
        </footer>
      </article>
    </main>
  );
}
