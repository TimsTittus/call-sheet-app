'use client';

import { use, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { CallSheet, CastMember, Scene } from '@/lib/types';
import { cacheSheet, getCachedSheet } from '@/lib/storage';
import { cn } from '@/lib/cn';
import { ViewerSkeleton } from '@/app/_components/skeletons';
import { EmptyState, StatusScreen } from '@/app/_components/status-screen';

type LoadStatus = 'loading' | 'ready' | 'notfound' | 'offline';

// ---------------------------------------------------------------------------
// Formatting helpers. All times are treated as the shoot's local time.
// ---------------------------------------------------------------------------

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

/** The epoch ms for a shoot-local date + "HH:MM", or null if either is bad. */
function callDateMs(dateISO: string, hhmm: string): number | null {
  const dm = DATE_RE.exec(dateISO.trim());
  const tm = TIME_RE.exec(hhmm.trim());
  if (!dm || !tm) return null;
  return new Date(
    Number(dm[1]),
    Number(dm[2]) - 1,
    Number(dm[3]),
    Number(tm[1]),
    Number(tm[2]),
    0,
    0
  ).getTime();
}

/** A positive duration in ms → "3d 4h" / "3h 20m" / "20m". */
function formatCountdown(ms: number): string {
  const total = Math.floor(ms / 1000);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

// ---------------------------------------------------------------------------
// Timeline model: scenes and cast calls merged, sorted ascending by time.
// Entries with no time sink to the bottom.
// ---------------------------------------------------------------------------

type TimelineItem =
  | { key: string; kind: 'scene'; time: string; scene: Scene }
  | { key: string; kind: 'cast'; time: string; cast: CastMember };

function buildTimeline(sheet: CallSheet): TimelineItem[] {
  const items: TimelineItem[] = [
    ...sheet.scenes.map(
      (scene): TimelineItem => ({
        key: `scene:${scene.id}`,
        kind: 'scene',
        time: scene.time,
        scene,
      })
    ),
    ...sheet.cast.map(
      (cast): TimelineItem => ({
        key: `cast:${cast.id}`,
        kind: 'cast',
        time: cast.callTime,
        cast,
      })
    ),
  ];
  // Zero-padded "HH:MM" sorts correctly as plain strings; empties last.
  return items.sort((a, b) => {
    const at = TIME_RE.test(a.time.trim()) ? a.time.trim() : '~';
    const bt = TIME_RE.test(b.time.trim()) ? b.time.trim() : '~';
    return at < bt ? -1 : at > bt ? 1 : 0;
  });
}

const ME_KEY = (id: string) => `me:sheet:${id}`;

export default function ViewerClient({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  const [sheet, setSheet] = useState<CallSheet | null>(null);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [offline, setOffline] = useState(false);
  const [selectedCastId, setSelectedCastId] = useState<string | null>(null);
  // 0 means "not ticked yet"; the countdown waits for the first real tick so we
  // never show a value computed from a stale mount-time clock.
  const [now, setNow] = useState(0);

  // Stale-while-revalidate: show the cached copy instantly, then refresh from
  // the server. If the network fails, keep the cached copy + flag offline.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const cached = getCachedSheet(id);
      if (cached) {
        setSheet(cached);
        setStatus('ready');
      }
      // Restore the "that's me" choice (after mount, so first paint is stable).
      try {
        setSelectedCastId(window.localStorage.getItem(ME_KEY(id)));
      } catch {
        /* storage unavailable */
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
        } else if (res.status === 404) {
          // Server reachable and the sheet is gone. If we have nothing cached,
          // show the not-found screen; otherwise keep the saved copy.
          if (!cached) setStatus('notfound');
        } else if (!cached) {
          setStatus('notfound');
        }
      } catch {
        // Network failure (offline). Keep the cached copy with a badge; if we
        // have no cache at all, say so honestly — this is not a 404.
        if (cancelled) return;
        if (cached) setOffline(true);
        else setStatus('offline');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id]);

  const selectedCast: CastMember | null = useMemo(() => {
    if (!sheet || !selectedCastId) return null;
    return sheet.cast.find((c) => c.id === selectedCastId) ?? null;
  }, [sheet, selectedCastId]);

  // Tick once a second only while someone is selected (drives the countdown).
  // `tick` fires once up front so the countdown appears without a 1s wait.
  useEffect(() => {
    if (!selectedCast) return;
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [selectedCast]);

  function selectCast(castId: string) {
    setSelectedCastId(castId);
    try {
      window.localStorage.setItem(ME_KEY(id), castId);
    } catch {
      /* storage unavailable */
    }
  }

  function clearSelection() {
    setSelectedCastId(null);
    try {
      window.localStorage.removeItem(ME_KEY(id));
    } catch {
      /* storage unavailable */
    }
  }

  // Scenes the selected person is in — the only honest signal is the daily
  // report's per-row artist list, so this lights up once a DPR exists.
  const myScenes = useMemo(() => {
    const set = new Set<string>();
    if (!selectedCast || !sheet?.dailyReport) return set;
    const nameLc = selectedCast.name.trim().toLowerCase();
    if (!nameLc) return set;
    for (const row of sheet.dailyReport.rows) {
      const inRow = row.artists
        .split(',')
        .map((a) => a.trim().toLowerCase())
        .includes(nameLc);
      if (inRow) set.add(row.sceneNumber.trim());
    }
    return set;
  }, [selectedCast, sheet]);

  if (status === 'loading') {
    return <ViewerSkeleton />;
  }

  if (status === 'offline') {
    return (
      <StatusScreen
        eyebrow="No connection"
        title="Not saved on this device"
        body="This call sheet hasn't been opened on this phone yet, so there's no saved copy to read without a signal. Open it once with a connection and it stays readable on location."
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
        eyebrow="Not found"
        title="Call sheet not found"
        body="This sheet has been removed, or the link is wrong. Ask the AD to re-share it."
      />
    );
  }

  const { shoot, cast } = sheet;
  const timeline = buildTimeline(sheet);

  // Personal countdown label (computed only once the clock has ticked).
  let countdownLabel = '';
  if (selectedCast) {
    const callMs = callDateMs(shoot.date, selectedCast.callTime);
    if (callMs == null) {
      countdownLabel = selectedCast.callTime ? '' : 'No call time set yet';
    } else if (now > 0) {
      const diff = callMs - now;
      if (diff > 60_000)
        countdownLabel = `Your call is in ${formatCountdown(diff)}`;
      else if (diff > -60_000) countdownLabel = 'Your call is now';
      else countdownLabel = 'Call time has passed';
    }
  }

  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6">
      {offline && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium text-muted"
        >
          Offline — showing saved copy
        </div>
      )}

      {/* Header card */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <h1 className="text-2xl font-bold leading-tight">
          {shoot.title || 'Untitled call sheet'}
        </h1>
        <p className="mt-1 text-muted">{formatDate(shoot.date)}</p>

        {shoot.location && (
          <p className="mt-3">
            {shoot.locationMapUrl ? (
              <a
                href={shoot.locationMapUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[44px] items-center font-medium text-accent underline underline-offset-2"
              >
                {shoot.location}
              </a>
            ) : (
              <span className="font-medium">{shoot.location}</span>
            )}
          </p>
        )}

        <div className="mt-4 border-t border-border pt-4">
          <p className="text-sm font-semibold uppercase tracking-wide text-muted">
            General call
          </p>
          <p className="mt-0.5 text-4xl font-bold tabular-nums">
            {shoot.generalCallTime ? formatTime(shoot.generalCallTime) : 'TBD'}
          </p>
        </div>

        {shoot.notes && (
          <p className="mt-4 whitespace-pre-wrap border-t border-border pt-4 text-muted">
            {shoot.notes}
          </p>
        )}
      </section>

      {/* "That's me" chips */}
      {cast.length > 0 && (
        <section className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
              That&apos;s me
            </h2>
            {selectedCast && (
              <button
                type="button"
                onClick={clearSelection}
                className="-mr-2 inline-flex min-h-[44px] items-center px-2 text-sm font-semibold text-accent"
              >
                Clear
              </button>
            )}
          </div>
          <div className="-mx-4 overflow-x-auto px-4">
            <div className="flex w-max gap-2">
              {cast.map((c) => {
                const active = c.id === selectedCastId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selectCast(c.id)}
                    aria-pressed={active}
                    className={cn(
                      'min-h-[44px] whitespace-nowrap rounded-full border px-4 font-medium active:scale-[0.98]',
                      active
                        ? 'border-accent bg-accent text-white'
                        : 'border-border bg-surface text-foreground'
                    )}
                  >
                    {c.name || 'Unnamed'}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Pinned personal card */}
      {selectedCast && (
        <section className="mt-4 rounded-2xl border-2 border-accent bg-surface p-5 shadow-sm">
          <p className="text-sm font-semibold uppercase tracking-wide text-accent">
            Your call
          </p>
          <p className="mt-1 text-xl font-bold">
            {selectedCast.name || 'You'}
            {selectedCast.character && (
              <span className="font-normal text-muted">
                {' '}
                as {selectedCast.character}
              </span>
            )}
          </p>
          <p className="mt-2 text-4xl font-bold tabular-nums">
            {selectedCast.callTime ? formatTime(selectedCast.callTime) : 'TBD'}
          </p>
          {countdownLabel && (
            <p className="mt-1 text-lg font-semibold text-accent-strong">
              {countdownLabel}
            </p>
          )}
        </section>
      )}

      {/* Timeline */}
      <section className="mt-6">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
          Day schedule
        </h2>

        {timeline.length === 0 ? (
          <EmptyState
            title="Nothing scheduled yet"
            hint="Scenes and cast call times will appear here as soon as the AD adds them."
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {timeline.map((item) => {
              const timeLabel = TIME_RE.test(item.time.trim())
                ? formatTime(item.time)
                : 'TBD';

              if (item.kind === 'cast') {
                const isMe = item.cast.id === selectedCastId;
                return (
                  <li key={item.key} className="flex gap-3">
                    <TimeRail label={timeLabel} />
                    <div
                      className={cn(
                        'flex-1 rounded-xl border px-4 py-3',
                        isMe
                          ? 'border-accent bg-accent/10'
                          : 'border-border bg-surface'
                      )}
                    >
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                        Cast call
                      </p>
                      <p className="mt-0.5 font-semibold">
                        Call — {item.cast.name || 'Unnamed'}
                        {item.cast.character && (
                          <span className="font-normal text-muted">
                            {' '}
                            ({item.cast.character})
                          </span>
                        )}
                      </p>
                    </div>
                  </li>
                );
              }

              const { scene } = item;
              const isCut = scene.status === 'cut';
              const isShot = scene.status === 'shot';
              const mine = myScenes.has(scene.number.trim());

              return (
                <li key={item.key} className="flex gap-3">
                  <TimeRail label={timeLabel} dimmed={isCut} />
                  <div
                    className={cn(
                      'flex-1 rounded-xl border px-4 py-3',
                      mine
                        ? 'border-accent bg-accent/10'
                        : 'border-border bg-surface',
                      isCut && 'opacity-50'
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex min-w-[2rem] items-center justify-center rounded-md border border-border bg-background px-2 py-0.5 text-sm font-bold tabular-nums',
                          isCut && 'line-through'
                        )}
                      >
                        {scene.number || '—'}
                      </span>
                      {isShot && (
                        <span className="text-sm font-semibold text-accent-strong">
                          ✓ Shot
                          {typeof scene.okTakes === 'number' &&
                            ` · ${scene.okTakes} OK take${
                              scene.okTakes === 1 ? '' : 's'
                            }`}
                        </span>
                      )}
                      {isCut && (
                        <span className="text-sm font-semibold text-danger">
                          Cut
                        </span>
                      )}
                    </div>
                    <p
                      className={cn(
                        'mt-1 font-medium',
                        isCut && 'line-through'
                      )}
                    >
                      {scene.description || 'Untitled scene'}
                    </p>
                    {scene.remarks && (
                      <p className="mt-0.5 text-sm text-muted">
                        {scene.remarks}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Footer */}
      <footer className="mt-8 border-t border-border pt-5">
        <Link
          href={`/s/${id}/report`}
          className="inline-flex min-h-[44px] items-center font-semibold text-accent"
        >
          Open full report →
        </Link>
      </footer>
    </main>
  );
}

function TimeRail({ label, dimmed }: { label: string; dimmed?: boolean }) {
  return (
    <div className="w-[4.5rem] shrink-0 pt-3 text-right">
      <span
        className={cn(
          'text-base font-bold leading-tight tabular-nums',
          dimmed ? 'text-muted line-through' : 'text-foreground'
        )}
      >
        {label}
      </span>
    </div>
  );
}
