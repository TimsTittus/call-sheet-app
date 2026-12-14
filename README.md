# Call Sheet

**Built for a crew member glancing at their phone on set.**

A call sheet tells everyone on a film shoot where to be and when. One person (the Assistant Director) creates it; 20–30 cast and crew read it on their phones, often outdoors in bright sun, in a hurry, usually to check one thing: *"when and where am I?"* That sentence drives every decision below.

---

## Try it

| Route | What it is |
| --- | --- |
| `/` | The AD's list of call sheets on this device |
| `/edit/[id]` | The editor — shoot day, scenes, cast, daily report |
| `/s/[id]` | **The shared link.** What the crew opens |
| `/s/[id]/report` | Daily Production Report — print, save as PDF, or export CSV |

```bash
bun install        # or: npm install
bun run dev        # or: npm run dev
```

Runs at `http://localhost:3000` with an in-memory store — no database needed to try it. The service worker is disabled in development on purpose; to exercise the PWA, run `npm run build && npm start`.

---

## Product decisions

**A shareable `/s/[id]` link, and no accounts.** The AD sends one URL to a group chat. Every tap of friction between a link and a call time is a crew member who doesn't check and turns up at the wrong place. Logging in to read a call time is friction nobody on a set will tolerate, so there is no auth at all: the id is an unguessable 8-character nanoid, and the link is the credential. That is the same security model as an unlisted file-share link, and it is the right trade for a document that is already pinned to a wall on set — but it *is* a trade, and it is the first thing that changes when this grows up (see [the seam](#the-architecture-and-the-seam)).

**Offline, as a real PWA.** Locations have bad signal. That's not an edge case, it's the normal condition on a shoot — basements, soundstages, a field an hour out of town. A call sheet that needs a connection is a call sheet that fails exactly when it's needed. Installing to the home screen also means the crew taps an icon, not a link buried in chat history.

**"That's me."** The sheet answers a general question; the crew member has a specific one. Tapping your own name pins your personal call time to the top with a live countdown, highlights your rows in the schedule, and remembers the choice on that device. One tap converts a shared document into a personal one.

**Sunlight-readable, not dark-mode.** The app deliberately ignores `prefers-color-scheme` and is always light, high-contrast, with large tabular times. Light-on-black is unreadable outdoors in direct sun, which is where this gets read.

**Fields a generic spreadsheet doesn't have.** The reason not to just use a Google Sheet is that the domain has structure worth encoding:

- **Scene status** — `scheduled` / `shot` / `cut`. A cut scene stays visible but struck through, because "is it cut?" is a question people ask all day.
- **OK takes** — how many usable takes per scene, the number the editor actually wants.
- **Hard disk / media number** — the drive the day's footage landed on, printed in a bordered box at the top of the report because it is the first thing an editor looks for and the most expensive thing to lose.
- **Per-performer call times** separate from the general call, which is what makes "that's me" possible.

A spreadsheet can hold all of this, but it can't highlight your row, count down to your call, print a clean report, or work offline.

---

## The architecture, and the seam

**Browser storage for offline resilience, a lightweight KV store for shared state.**

```
Browser                             Server
┌──────────────────────────┐        ┌─────────────────────────┐
│ localStorage             │        │ Route Handlers          │
│  callsheet:index  (list) │◀────▶ │  POST /api/sheets       │
│  cache:sheet:<id> (full) │        │  GET  /api/sheets/[id]  │
│  me:sheet:<id>  ("me")   │        │  PUT  /api/sheets/[id]  │
└──────────────────────────┘        └───────────┬─────────────┘
                                                 │
┌──────────────────────────┐        ┌───────────▼─────────────┐
│ Service worker (Serwist) │        │ Upstash Redis           │
│  precached app shell     │        │  sheet:<id> → CallSheet │
│  runtime page/API caches │        │  (in-memory fallback    │
└──────────────────────────┘        │   when unconfigured)    │
                                    └─────────────────────────┘
```

Every read is **stale-while-revalidate**: paint the locally cached copy instantly, then refresh from the server, and if the network fails keep the cached copy and say so in a badge. Two independent layers have to fail before a crew member sees nothing — the service worker cache (app shell, pages, API responses) and `localStorage` (the sheet data itself).

A key consequence: the viewer distinguishes *"this sheet was deleted"* from *"you're offline and this phone has never seen it"*. Telling someone their call sheet is gone when they're really just in a basement is the kind of small lie that costs someone a call time.

**The seam: auth and live multi-user remarks are the next step.** The server is deliberately a thin key-value API over whole `CallSheet` documents. That shape is what makes the offline story simple — and it's also the honest limitation. There is no user identity, so `PUT` is last-write-wins: two people editing the same sheet will clobber each other. Remarks are a field on the document, not a stream. Replacing the store with a per-user, per-field model is the natural next commit, and nothing in the UI assumes otherwise.

### Stack

- **Next.js 16** (App Router, Turbopack) with **Cache Components** and **Partial Prefetching** enabled. Each dynamic route is a thin server wrapper around a client component behind `<Suspense>`, so the prefetched static shell *is* the loading skeleton.
- **Serwist** (`@serwist/turbopack`) for the service worker. The worker source is `app/sw.ts`; it is bundled with esbuild and prerendered at build time by `app/serwist/[path]/route.ts`, then served from `/serwist/sw.js`.
- **Tailwind CSS v4** with design tokens in `app/globals.css`.
- **Upstash Redis** over REST, so it works from any serverless runtime with no connection pooling.

> Two Cache Components details worth knowing if you touch the service worker: route segment configs (`dynamic`, `revalidate`, `dynamicParams`) are unsupported and fail the build, so `app/serwist/[path]/route.ts` exports only `GET` and `generateStaticParams`; and bundling the worker is wrapped in `'use cache'` so it happens at build time. Without that, the route goes dynamic and the precache manifest would be globbed at request time from a `.next/static` directory that doesn't exist in a serverless function.

### Project layout

```
app/
  page.tsx                   AD's sheet list
  edit/[id]/                 editor (server wrapper + client)
  s/[id]/                    viewer, and report/ beneath it
  api/sheets/                route handlers
  _components/               skeletons, status + empty states
  sw.ts                      service worker source
  serwist/[path]/route.ts    builds + serves the worker
  manifest.ts                web app manifest
  ~offline/                  offline fallback document
  not-found.tsx              404
lib/
  types.ts  storage.ts  store.ts  kv.ts  csv.ts  defaults.ts
scripts/
  generate-icons.mjs         draws the PWA icons, no image deps
```

---

## Deploying

### 1. Create a free Upstash Redis database

1. Sign up at [console.upstash.com](https://console.upstash.com) and click **Create Database**.
2. Give it a name, pick the region closest to your users, and create it on the **Free** plan.
3. On the database page, open the **REST API** section and copy the two values:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`

### 2. Deploy to Vercel

1. Push this repo to GitHub, then **Add New → Project** at [vercel.com/new](https://vercel.com/new) and import it. Vercel detects Next.js and `bun.lock` on its own — no build settings to change.
2. Before the first deploy, open **Environment Variables** and add both values from step 1, for Production, Preview and Development:

   | Name | Value |
   | --- | --- |
   | `UPSTASH_REDIS_REST_URL` | `https://....upstash.io` |
   | `UPSTASH_REDIS_REST_TOKEN` | the REST token |

3. Deploy. To run against the same database locally, put the same two lines in `.env.local`.

> If the variables are missing the app still builds and runs — `lib/store.ts` falls back to an in-memory map. That is fine for a demo, but sheets vanish on every cold start, so set them for anything real.

### 3. Check the PWA

Open the deployed URL on a phone (or Chrome desktop), **Add to Home Screen**, then turn the network off and reopen a sheet you've already viewed. Service workers need HTTPS, which Vercel provides by default.

---

## How I used AI tools

The brief asks for this, so, honestly and specifically: I built this with **Claude Code** (Claude Opus), and used it for four distinct things.

- **Scaffolding and boilerplate.** The Next.js project setup, route wrappers, the CSV writer, the Tailwind token layer, and the PWA plumbing (manifest, service worker, icon generator) were drafted by Claude and then edited down. This is where it saved the most time and where it needed the least supervision.
- **The data model.** `lib/types.ts` came out of a back-and-forth about what a call sheet actually contains versus what a Daily Production Report needs, which is where splitting `Scene` from `DailyReportRow` came from. I pushed back on a first pass that modelled the report as a view over scenes; it isn't, because rows get added for things that were never scheduled.
- **Debugging.** Most usefully on Next.js 16's Cache Components rules, which are new enough that the service-worker route needed real reading of the installed docs rather than recall — the route segment configs that Serwist returns fail the build under Cache Components, and the worker has to be bundled behind `'use cache'` or it silently becomes a request-time route that would ship a broken precache manifest in production.
- **Styling.** The sunlight-readable palette, the timeline layout, the loading skeletons and the empty states were iterated with Claude against a 320px viewport.

**I reviewed and tested every phase before moving to the next one** — read every diff, ran the app, and checked the acceptance criteria by hand rather than taking "done" at face value. The judgement calls above (no auth, light-only, what belongs in the report) are mine; Claude argued some of them with me and lost a few.

**The most important thing, though, came from outside the tooling.** I asked a friend who works in this field and has drafted the same kind of call sheets, and I studied how it actually worked for them — the real workflow, the issues they ran into, the things that break on set. That's what made the picture clear for me. Every product decision above rests on that conversation, not on guesswork about the domain.

---

## Roadmap

- **Availability-driven scheduling.** Collect each performer's availability, then let the AD build the day around it — and flag a scene scheduled against someone who isn't free. This is the feature that turns the app from a document into a tool.
- **Live team remarks.** Per-scene notes from the floor (continuity, camera, sound) streaming to everyone's sheet as the day moves. Needs the identity and per-field store described in [the seam](#the-architecture-and-the-seam).
- **Google Sheets import/export.** Most productions already have the day in a spreadsheet. Importing it is the cheapest way to get a first call sheet in, and exporting it back is the cheapest way to leave — which makes adopting this a low-risk decision.
