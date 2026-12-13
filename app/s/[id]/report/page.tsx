import { Suspense } from 'react';
import Link from 'next/link';

// Stub for Phase 3 (the Daily Progress Report). It exists only so the viewer's
// "Open full report →" link does not 404 before the real report is built.
export default function ReportPage(props: PageProps<'/s/[id]/report'>) {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-10">
      <h1 className="text-2xl font-bold">Full report</h1>
      <p className="mt-2 text-muted">Coming soon.</p>
      <Suspense
        fallback={
          <span className="mt-4 inline-block font-semibold text-muted">
            ← Back to the call sheet
          </span>
        }
      >
        <ReportBackLink params={props.params} />
      </Suspense>
    </main>
  );
}

// Reading `params` opts into request-time rendering, so it lives behind the
// Suspense boundary above to keep the rest of the page in the static shell.
async function ReportBackLink({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Link
      href={`/s/${id}`}
      className="mt-4 inline-block font-semibold text-accent"
    >
      ← Back to the call sheet
    </Link>
  );
}
