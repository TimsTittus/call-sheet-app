import { cn } from '@/lib/cn';

/**
 * Loading skeletons for the three fetching screens.
 *
 * These are used twice over, which is the point: once as the `<Suspense>`
 * fallback in each route's server wrapper — under Partial Prerendering that
 * fallback *is* the prefetched static shell — and again as the client
 * component's own `status === 'loading'` state. Same markup both times, so the
 * box sizes never move between the shell, the fetch and the real content.
 *
 * Shapes deliberately mirror the real layout's metrics (card padding, type
 * sizes, gaps) to keep cumulative layout shift at zero.
 */

/** One grey block. Decorative — the surrounding region carries the a11y role. */
function Bar({ className }: { className?: string }) {
  return <div className={cn('rounded-md bg-border', className)} />;
}

/**
 * Wraps a skeleton so assistive tech announces "Loading" once, instead of
 * reading a tree of empty boxes.
 */
function Shell({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <main className={className}>
      <div role="status" aria-busy="true" aria-live="polite">
        <span className="sr-only">{label}</span>
        <div aria-hidden="true" className="animate-pulse">
          {children}
        </div>
      </div>
    </main>
  );
}

/** `/s/[id]` — header card, "that's me" chips, day schedule. */
export function ViewerSkeleton() {
  return (
    <Shell
      label="Loading call sheet…"
      className="mx-auto w-full max-w-md px-4 pb-16 pt-6"
    >
      {/* Header card */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <Bar className="h-7 w-3/4" />
        <Bar className="mt-2 h-5 w-1/2" />
        <Bar className="mt-3 h-5 w-2/3" />
        <div className="mt-4 border-t border-border pt-4">
          <Bar className="h-4 w-28" />
          <Bar className="mt-1.5 h-10 w-40" />
        </div>
      </section>

      {/* "That's me" chips */}
      <section className="mt-5">
        <Bar className="h-4 w-24" />
        <div className="mt-2 flex gap-2">
          <Bar className="h-11 w-28 rounded-full" />
          <Bar className="h-11 w-24 rounded-full" />
          <Bar className="h-11 w-20 rounded-full" />
        </div>
      </section>

      {/* Day schedule */}
      <section className="mt-6">
        <Bar className="h-4 w-32" />
        <ul className="mt-3 flex flex-col gap-3">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="flex gap-3">
              <div className="w-[4.5rem] shrink-0 pt-3">
                <Bar className="ml-auto h-5 w-16" />
              </div>
              <div className="flex-1 rounded-xl border border-border bg-surface px-4 py-3">
                <Bar className="h-4 w-20" />
                <Bar className="mt-2 h-5 w-5/6" />
              </div>
            </li>
          ))}
        </ul>
      </section>
    </Shell>
  );
}

/** `/edit/[id]` — shoot-day form, then the scene and cast sections. */
export function EditorSkeleton() {
  return (
    <Shell
      label="Loading editor…"
      className="mx-auto w-full max-w-3xl px-4 pb-28 pt-6"
    >
      <div className="mb-5 flex items-center justify-between">
        <Bar className="h-5 w-24" />
        <Bar className="h-5 w-8" />
      </div>

      {/* Shoot day */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <Bar className="h-6 w-32" />
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i}>
              <Bar className="h-4 w-24" />
              <Bar className="mt-1.5 h-11 w-full rounded-lg" />
            </div>
          ))}
        </div>
      </section>

      {/* Scenes + cast */}
      {[0, 1].map((s) => (
        <section
          key={s}
          className="mt-5 rounded-2xl border border-border bg-surface p-5 shadow-sm"
        >
          <div className="mb-4 flex items-center justify-between">
            <Bar className="h-6 w-28" />
            <Bar className="h-11 w-32 rounded-lg" />
          </div>
          <div className="flex flex-col gap-4">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="rounded-xl border border-border bg-background/60 p-4"
              >
                <Bar className="h-4 w-20" />
                <Bar className="mt-1.5 h-11 w-full rounded-lg" />
              </div>
            ))}
          </div>
        </section>
      ))}
    </Shell>
  );
}

/** `/s/[id]/report` — toolbar, shoot header, media number, rows. */
export function ReportSkeleton() {
  return (
    <Shell
      label="Loading daily production report…"
      className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Bar className="h-5 w-28" />
        <div className="flex w-full gap-2 sm:w-auto">
          <Bar className="h-11 flex-1 rounded-xl sm:w-36 sm:flex-none" />
          <Bar className="h-11 flex-1 rounded-xl sm:w-44 sm:flex-none" />
        </div>
      </div>

      <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-7">
        <Bar className="h-4 w-48" />
        <Bar className="mt-2 h-8 w-2/3" />

        <div className="mt-3 grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i}>
              <Bar className="h-3.5 w-20" />
              <Bar className="mt-1.5 h-5 w-32" />
            </div>
          ))}
        </div>

        {/* Media number block */}
        <div className="mt-5 rounded-xl border-2 border-border px-4 py-3">
          <Bar className="h-3.5 w-40" />
          <Bar className="mt-1.5 h-8 w-28" />
        </div>

        <Bar className="mt-6 h-4 w-32" />
        <div className="mt-3 flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="rounded-xl border border-border bg-background/60 p-4"
            >
              <Bar className="h-5 w-24" />
              <Bar className="mt-2 h-5 w-4/5" />
            </div>
          ))}
        </div>
      </article>
    </Shell>
  );
}
