import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Page not found — Call Sheet',
  description: 'That link does not point anywhere in Call Sheet.',
};

/**
 * Root 404. Next sends this file with every route in the app, so it stays a
 * Server Component with plain `<Link>`s and no client JavaScript.
 */
export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-muted">
          Error 404
        </p>
        <h1 className="mt-1 text-2xl font-bold leading-tight">
          Nothing scheduled here
        </h1>
        <p className="mt-3 text-muted">
          That link doesn&apos;t point to a page in Call Sheet. It may have a
          typo, or the call sheet it pointed to has been removed.
        </p>

        <Link
          href="/"
          className="mt-5 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-accent px-5 font-semibold text-white active:scale-[0.99] hover:bg-accent-strong"
        >
          My call sheets
        </Link>
      </div>

      <p className="mt-4 px-1 text-sm text-muted">
        If someone sent you this link, ask them to re-share it from the call
        sheet&apos;s Share button.
      </p>
    </main>
  );
}
