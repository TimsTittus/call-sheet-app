import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Offline — Call Sheet',
  description: 'You are offline and this page has not been saved to this device.',
  robots: { index: false, follow: false },
};

/**
 * Served by the service worker when a document request fails and the page was
 * never visited on this device. Precached at install time — see the
 * `additionalPrecacheEntries` entry in `app/serwist/[path]/route.ts`.
 */
export default function OfflinePage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-muted">
          No connection
        </p>
        <h1 className="mt-1 text-2xl font-bold leading-tight">
          You&apos;re offline
        </h1>
        <p className="mt-3 text-muted">
          This page hasn&apos;t been saved to this device yet, so there&apos;s
          nothing to show without a signal.
        </p>
        <p className="mt-3 text-muted">
          Call sheets you&apos;ve already opened on this phone still work —
          open one from your list.
        </p>

        <Link
          href="/"
          className="mt-5 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-accent px-5 font-semibold text-white active:scale-[0.99] hover:bg-accent-strong"
        >
          My call sheets
        </Link>
      </div>

      <p className="mt-4 px-1 text-sm text-muted">
        Tip: open the sheet once while you have signal and it stays readable
        on location.
      </p>
    </main>
  );
}
