import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cacheLife } from 'next/cache';
import { createSerwistRoute } from '@serwist/turbopack';

/**
 * Builds and serves the service worker bundle at `/serwist/sw.js`
 * (plus its sourcemap). Serwist's Turbopack integration compiles `app/sw.ts`
 * with esbuild and injects a precache manifest built from the real build
 * output, then hands the result to this Route Handler.
 *
 * Two Cache Components accommodations, both load-bearing:
 *
 * 1. `createSerwistRoute` also returns `dynamic`, `dynamicParams` and
 *    `revalidate` route-segment configs. We do NOT re-export them: under
 *    `cacheComponents: true` those exports are unsupported and fail the build.
 *
 * 2. Bundling the worker is uncached IO, which would bail the handler out of
 *    prerendering and leave it dynamic (`ƒ`). That would be wrong, not just
 *    slow: the precache manifest is globbed from `.next/static`, which does
 *    not exist in a serverless function's filesystem, so a request-time build
 *    would emit a manifest missing every asset. Wrapping the work in
 *    `'use cache'` lets Next prerender both worker files at build time.
 */

/**
 * Revision for the precached offline fallback. Serwist re-fetches a precache
 * entry only when its revision changes, so tie it to the page's own source.
 * Read at module scope (build time), never per request.
 */
const offlineRevision = createHash('sha256')
  .update(readFileSync(join(process.cwd(), 'app/~offline/page.tsx')))
  .digest('hex')
  .slice(0, 16);

const serwistRoute = createSerwistRoute({
  swSrc: 'app/sw.ts',
  // Default on Linux is esbuild-wasm; we install native esbuild, which is
  // both faster and the binary that is actually present.
  useNativeEsbuild: true,
  // The default globs only cover `.next/static/**` and `public/**`, so the
  // offline fallback document has to be named explicitly to be precached.
  additionalPrecacheEntries: [{ url: '/~offline', revision: offlineRevision }],
});

/**
 * Bundles one worker file and returns it as plain data. `Response` objects are
 * not serializable, so the cached unit is the text plus its content type; the
 * handler re-wraps it.
 */
async function buildWorkerFile(
  path: string
): Promise<{ body: string; contentType: string }> {
  'use cache';
  // The worker is a build artifact: it only changes when the app is rebuilt.
  cacheLife('max');

  const response = await serwistRoute.GET(
    new Request(`http://serwist.local/serwist/${path}`),
    { params: Promise.resolve({ path }) }
  );

  return {
    body: await response.text(),
    contentType:
      response.headers.get('Content-Type') ?? 'application/javascript',
  };
}

/**
 * The only files this route ever emits. Anything else is a stray request, and
 * must not reach the bundler: we cannot set `dynamicParams = false` under Cache
 * Components, so without this guard an unknown path would try to build the
 * worker at request time.
 */
const WORKER_FILES = /^sw\.js(\.map)?$/;

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ path: string }> }
) {
  const { path } = await params;

  if (!WORKER_FILES.test(path)) {
    return new Response('Not found', { status: 404 });
  }

  const { body, contentType } = await buildWorkerFile(path);

  return new Response(body, {
    headers: {
      'Content-Type': contentType,
      // Lets a worker served from /serwist/ control the whole origin.
      'Service-Worker-Allowed': '/',
      // Always revalidate the worker itself, so a deploy is picked up.
      'Cache-Control': 'public, max-age=0, must-revalidate',
    },
  });
}

export const generateStaticParams = serwistRoute.generateStaticParams;
