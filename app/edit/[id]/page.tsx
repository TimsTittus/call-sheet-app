import { Suspense } from 'react';
import EditorClient from './editor-client';

// Thin server wrapper. The client editor reads `params` (dynamic), so it lives
// behind a Suspense boundary — required by Cache Components for prerendering.
export default function EditPage(props: PageProps<'/edit/[id]'>) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-3xl px-4 py-10 text-muted">
          Loading…
        </main>
      }
    >
      <EditorClient params={props.params} />
    </Suspense>
  );
}
