import { Suspense } from 'react';
import ViewerClient from './viewer-client';

// Thin server wrapper. The viewer is a Client Component (so it can read the
// offline cache and run a live countdown), and it reads `params` (dynamic),
// so it lives behind a Suspense boundary — required by Cache Components for
// prerendering the static shell.
export default function ViewPage(props: PageProps<'/s/[id]'>) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-md px-4 py-10 text-muted">
          Loading…
        </main>
      }
    >
      <ViewerClient params={props.params} />
    </Suspense>
  );
}
