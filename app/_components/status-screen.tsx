import Link from 'next/link';

/**
 * The full-screen message used for the dead ends: a sheet that doesn't exist,
 * and a sheet that exists but isn't on this device with the signal down.
 *
 * Those two are kept distinct on purpose. "Not found" and "no signal" need
 * different actions from the reader, and telling a crew member their call
 * sheet was deleted when they are really just in a basement is the kind of
 * small lie that costs someone a call time.
 */
export function StatusScreen({
  eyebrow,
  title,
  body,
  width = 'md',
  children,
}: {
  eyebrow: string;
  title: string;
  body: React.ReactNode;
  width?: 'md' | '3xl';
  children?: React.ReactNode;
}) {
  return (
    <main
      className={`mx-auto w-full px-4 py-12 ${
        width === 'md' ? 'max-w-md' : 'max-w-3xl'
      }`}
    >
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-muted">
          {eyebrow}
        </p>
        <h1 className="mt-1 text-2xl font-bold leading-tight">{title}</h1>
        <div className="mt-3 text-muted">{body}</div>

        {children && <div className="mt-5 flex flex-col gap-2">{children}</div>}

        <Link
          href="/"
          className="mt-2 flex min-h-[44px] w-full items-center justify-center rounded-xl border border-border px-5 font-semibold text-accent active:scale-[0.99]"
        >
          My call sheets
        </Link>
      </div>
    </main>
  );
}

/**
 * An empty-list placeholder sized like the cards it stands in for, so adding
 * the first row doesn't shift the page.
 */
export function EmptyState({
  title,
  hint,
  children,
}: {
  title: string;
  hint: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-background/60 px-5 py-8 text-center">
      <p className="font-medium">{title}</p>
      <p className="mx-auto mt-1 max-w-xs text-sm text-muted">{hint}</p>
      {children && <div className="mt-3">{children}</div>}
    </div>
  );
}
