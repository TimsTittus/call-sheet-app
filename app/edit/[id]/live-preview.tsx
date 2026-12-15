import type { CallSheet } from '@/lib/types';
import { cn } from '@/lib/cn';

/**
 * The read-only rendering of the sheet the crew will receive, shown beside the
 * form on desktop and under it on a phone.
 *
 * It is a pure function of the editor's `sheet` state, so every keystroke in
 * the form lands here on the same render — there is no second copy of the data
 * to keep in step, and nothing has to be saved first.
 */

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{1,2}):(\d{2})$/;

/** "2026-12-13" → "Sun, Dec 13, 2026" (raw string if unparseable). */
function formatDate(iso: string): string {
  const m = DATE_RE.exec(iso.trim());
  if (!m) return iso;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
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

/** A time cell's label: the formatted time, or "TBD" while it is still empty. */
function timeLabel(hhmm: string): string {
  return TIME_RE.test(hhmm.trim()) ? formatTime(hhmm) : 'TBD';
}

const metaLabel = 'text-xs font-semibold uppercase tracking-wide text-muted';
const sectionHeading = 'text-sm font-bold';
/** Header labels shrink a step on a narrow phone so they don't break mid-word. */
const colHead =
  'px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-muted sm:text-[11px]';
/**
 * Shared column rhythm: time, then a short code, then the free text. The two
 * fixed columns are tighter below `sm` so the description still has room at a
 * 320px viewport.
 */
const rowGrid =
  'grid grid-cols-[3.5rem_2.25rem_minmax(0,1fr)] items-baseline gap-2 sm:grid-cols-[4.75rem_3rem_minmax(0,1fr)]';
/**
 * The cast table: time, actor, character. On a narrow phone there isn't room
 * for three columns, so the character folds under the actor's name instead.
 */
const castGrid =
  'grid grid-cols-[3.5rem_minmax(0,1fr)] items-baseline gap-2 sm:grid-cols-[4.75rem_minmax(0,1fr)_minmax(0,1fr)]';
/** The time reads a step smaller on a narrow phone so it stays on one line. */
const timeCell = 'text-xs font-semibold tabular-nums sm:text-sm';

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-3 py-5 text-center text-sm text-muted">{children}</p>
  );
}

export default function LivePreview({ sheet }: { sheet: CallSheet }) {
  const { shoot, scenes, cast } = sheet;

  return (
    <section
      aria-label="Live preview"
      className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5"
    >
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
        Live preview
      </h2>

      <div className="overflow-hidden rounded-xl border border-border">
        {/* Masthead — the first thing the crew sees on the shared link. */}
        <div className="flex items-start justify-between gap-4 bg-foreground px-4 py-4 text-white sm:px-5">
          <p className="min-w-0 text-xl font-bold leading-tight">
            {shoot.title.trim() || 'Call sheet'}
          </p>
          <div className="shrink-0 text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-white/70">
              General call
            </p>
            <p className="mt-0.5 text-lg font-bold tabular-nums">
              {shoot.generalCallTime ? formatTime(shoot.generalCallTime) : '—'}
            </p>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <dt className={metaLabel}>Shoot date</dt>
              <dd className="mt-0.5 font-semibold">
                {shoot.date ? formatDate(shoot.date) : 'Date pending'}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className={metaLabel}>Location</dt>
              <dd className="mt-0.5 font-semibold">
                {shoot.location.trim() || 'Location pending'}
              </dd>
            </div>
          </dl>

          {shoot.notes?.trim() && (
            <p className="mt-4 whitespace-pre-wrap border-t border-border pt-4 text-sm text-muted">
              {shoot.notes}
            </p>
          )}

          {/* Scene schedule — in the order the AD entered it, so rows don't
              jump around under the cursor while a time is being typed. */}
          <div className="mt-5 border-t border-border pt-5">
            <h3 className={sectionHeading}>Scene schedule</h3>
            <div className="mt-2 overflow-hidden rounded-lg border border-border">
              <div className={cn(rowGrid, colHead, 'bg-background')}>
                <span>Shoot time</span>
                <span>Scene</span>
                <span>Description</span>
              </div>

              {scenes.length === 0 ? (
                <Empty>No scenes scheduled yet.</Empty>
              ) : (
                <ul className="divide-y divide-border">
                  {scenes.map((sc) => {
                    const isCut = sc.status === 'cut';
                    const isShot = sc.status === 'shot';
                    return (
                      <li
                        key={sc.id}
                        className={cn(
                          rowGrid,
                          'px-3 py-2.5 text-sm',
                          isCut && 'opacity-50'
                        )}
                      >
                        <span className={timeCell}>
                          {timeLabel(sc.time)}
                        </span>
                        <span
                          className={cn(
                            'font-bold tabular-nums',
                            isCut && 'line-through'
                          )}
                        >
                          {sc.number.trim() || '—'}
                        </span>
                        <span className="min-w-0">
                          <span className={cn(isCut && 'line-through')}>
                            {sc.description.trim() || 'Untitled scene'}
                          </span>
                          {isShot && (
                            <span className="ml-1.5 whitespace-nowrap text-xs font-semibold text-accent-strong">
                              ✓ Shot
                            </span>
                          )}
                          {isCut && (
                            <span className="ml-1.5 whitespace-nowrap text-xs font-semibold text-danger">
                              Cut
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          <div className="mt-5 border-t border-border pt-5">
            <h3 className={sectionHeading}>Cast calls</h3>
            <div className="mt-2 overflow-hidden rounded-lg border border-border">
              <div className={cn(castGrid, colHead, 'bg-background')}>
                <span>Call time</span>
                <span>Actor</span>
                <span className="hidden sm:block">Character</span>
              </div>

              {cast.length === 0 ? (
                <Empty>No cast calls added yet.</Empty>
              ) : (
                <ul className="divide-y divide-border">
                  {cast.map((c) => (
                    <li
                      key={c.id}
                      className={cn(castGrid, 'px-3 py-2.5 text-sm')}
                    >
                      <span className={timeCell}>{timeLabel(c.callTime)}</span>
                      <span className="min-w-0 font-medium">
                        {c.name.trim() || 'Unnamed'}
                        <span className="block font-normal text-muted sm:hidden">
                          {c.character.trim() || '—'}
                        </span>
                      </span>
                      <span className="hidden min-w-0 text-muted sm:block">
                        {c.character.trim() || '—'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <p className="mt-5 border-t border-border pt-4 text-xs text-muted">
            All times are local to the shoot location.
          </p>
        </div>
      </div>
    </section>
  );
}
