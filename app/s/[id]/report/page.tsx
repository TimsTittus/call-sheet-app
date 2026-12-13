import { Suspense } from 'react';
import ReportClient from '../report-client';

// Thin server wrapper, matching the viewer. The report is a Client Component
// (it reads the offline cache, builds the CSV and calls window.print()), and it
// reads `params` (dynamic), so it lives behind a Suspense boundary — required
// by Cache Components for prerendering the static shell.
export default function ReportPage(props: PageProps<'/s/[id]/report'>) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-3xl px-4 py-10 text-muted">
          Loading…
        </main>
      }
    >
      <ReportClient params={props.params} />
    </Suspense>
  );
}
