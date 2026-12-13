import type { MetadataRoute } from 'next';

/**
 * Web app manifest, via Next's `app/manifest.ts` file convention — Next serves
 * it at `/manifest.webmanifest` and injects the `<link rel="manifest">` tag
 * into every page, so the layout does not have to.
 *
 * `theme_color` deliberately matches `--background` in `app/globals.css` and
 * the `themeColor` in the root layout's viewport, so the browser chrome blends
 * into the page instead of drawing a seam above the header.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Call Sheet — where to be and when',
    short_name: 'Call Sheet',
    description:
      'The call sheet for your film shoot: call times, scene schedule and the daily production report, readable on set with no signal.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f5f5f4',
    theme_color: '#f5f5f4',
    categories: ['productivity', 'utilities'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
