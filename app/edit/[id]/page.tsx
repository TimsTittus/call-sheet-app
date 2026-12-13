import { Suspense } from 'react';
import EditorClient from './editor-client';
import { EditorSkeleton } from '@/app/_components/skeletons';

// Thin server wrapper. The client editor reads `params` (dynamic), so it lives
// behind a Suspense boundary — required by Cache Components for prerendering.
export default function EditPage(props: PageProps<'/edit/[id]'>) {
  return (
    <Suspense fallback={<EditorSkeleton />}>
      <EditorClient params={props.params} />
    </Suspense>
  );
}
