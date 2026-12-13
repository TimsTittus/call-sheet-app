import { Suspense } from 'react';
import ViewerClient from './viewer-client';
import { ViewerSkeleton } from '@/app/_components/skeletons';

// Thin server wrapper. The viewer is a Client Component (so it can read the
// offline cache and run a live countdown), and it reads `params` (dynamic),
// so it lives behind a Suspense boundary — required by Cache Components for
// prerendering the static shell.
//
// Under Partial Prerendering this fallback is the shell that gets prefetched,
// so it is a full skeleton rather than a word: on a bad connection the crew
// sees the shape of their call sheet immediately.
export default function ViewPage(props: PageProps<'/s/[id]'>) {
  return (
    <Suspense fallback={<ViewerSkeleton />}>
      <ViewerClient params={props.params} />
    </Suspense>
  );
}
