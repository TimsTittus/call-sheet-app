import { Suspense } from 'react';
import ReportClient from '../report-client';
import { ReportSkeleton } from '@/app/_components/skeletons';

// Thin server wrapper, matching the viewer. The report is a Client Component
// (it reads the offline cache, builds the CSV and calls window.print()), and it
// reads `params` (dynamic), so it lives behind a Suspense boundary — required
// by Cache Components for prerendering the static shell.
export default function ReportPage(props: PageProps<'/s/[id]/report'>) {
  return (
    <Suspense fallback={<ReportSkeleton />}>
      <ReportClient params={props.params} />
    </Suspense>
  );
}
