/// <reference lib="esnext" />
/// <reference lib="webworker" />

/**
 * Service worker source. Bundled by esbuild and served from
 * `app/serwist/[path]/route.ts` at `/serwist/sw.js`.
 *
 * Why a service worker at all: crews read the call sheet on location, where
 * signal is often bad or absent. The sheet's *data* already survives offline in
 * localStorage (see `lib/storage.ts`); this worker makes the *app itself*
 * survive offline, so opening the link with the radio off still renders.
 */

import { defaultCache } from '@serwist/turbopack/worker';
import {
  Serwist,
  type PrecacheEntry,
  type SerwistGlobalConfig,
} from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    // Replaced at build time with the generated precache manifest.
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

// Module-scoped, so this shadows the DOM `self` rather than clashing with it.
declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  // A call sheet changes during the day — when a new version is available,
  // take over straight away rather than waiting for every tab to close.
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: defaultCache,
  fallbacks: {
    entries: [
      {
        url: '/~offline',
        matcher: ({ request }) => request.destination === 'document',
      },
    ],
  },
});

serwist.addEventListeners();
