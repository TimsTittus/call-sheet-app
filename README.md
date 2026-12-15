# Call Sheet

**Built for a crew member glancing at their phone on set.**

A call sheet tells everyone on a film shoot where to be and when. One person (the Assistant Director) creates it; 20–30 cast and crew read it on their phones, often outdoors in bright sun, in a hurry, usually to check one thing: *"when and where am I?"* That sentence drives every decision below.

---

## Try it

| Route | What it is |
| --- | --- |
| `/` | The AD's list of call sheets on this device |
| `/edit/[id]` | The editor — shoot day, scenes, cast, daily report, with a live preview of the crew's view beside it |
| `/s/[id]` | **The shared link.** What the crew opens |
| `/s/[id]/report` | Daily Production Report — print, save as PDF, or export CSV |

```bash
bun install        # or: npm install
bun run dev        # or: npm run dev
```

Runs at `http://localhost:3000` with an in-memory store — no database needed to try it. The service worker is disabled in development on purpose; to exercise the PWA, run `npm run build && npm start`.

Dictation and AI scene import need a `GROQ_API_KEY` in `.env.local` (see [Deploying](#2-optional-add-a-groq-key-for-dictation-and-ai-import)). Without one they don't appear, and nothing else changes.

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

## Getting the day *into* the app

Everything above is about the crew reading the sheet. The other half of the problem is the AD, at the end of a long day, typing the next one in. That's where the sheet actually dies: not because the viewer is bad, but because filling in twenty scenes by hand on a phone is work nobody wants to do.

The day arrives as a mess — a WhatsApp voice note from the director, a paragraph of notes, a photographed whiteboard transcribed badly. So the editor takes the mess.

### Dictate it

A **mic button** in the editor records, transcribes with Groq's `whisper-large-v3-turbo`, and **appends** the transcript to the notes box. Appending rather than replacing is the whole point: the AD can dictate scene by scene, stop, fix a word, and keep going.

The recorder is held to speech-grade mono (32 kbps) and auto-stops at 90 seconds, which keeps a real clip around a few hundred KB — well inside the ~4.5 MB serverless body limit. Cancelling a take detaches the handlers *before* stopping, so an abandoned recording can never upload or land in the box, and the mic track is released on cancel, on stop, and on unmount, so the browser's recording indicator always goes out.

### Then let the model propose scenes

Press **Extract** and the notes go to `openai/gpt-oss-120b` on Groq, which returns scene numbers, descriptions and shoot times. Four decisions matter more than the model choice:

**It proposes; it never writes.** Extracted scenes land in an editable review table. The AD fixes numbers and times, deletes rows that aren't scenes, and only then presses import — which **appends**, and never touches an existing scene. There is no path by which a model's guess silently becomes the document the crew reads.

**The hard part is time, and it is spelled out, not hoped for.** Dictated times are informal: "7 morning", "night 7 30", "12 at night", "7:30pm". The system prompt pins each of these to 24-hour `HH:mm` case by case — including the three different things "12" can mean — and, crucially, says to **leave the time blank when cues conflict or the value is ambiguous**. A blank time an AD notices beats a confident wrong one they don't. The same goes for scene numbers: ordinals and cardinals ("Scene One", "1st scene") normalize to digits, letter suffixes survive ("Scene Two A" → `2A`), and relative references ("next scene") resolve from the preceding scene.

**The sheet's existing scenes are sent as numbering context — numbers only.** When the AD dictates a second batch, the model needs to know the sheet already goes up to 7 so "next scene" means 8. It does *not* need the old descriptions or times, and sending them invites the model to re-emit old scenes as new ones. So the context payload is `{ number }` and nothing else, capped at the last 30 — a cheap structural fix for a failure mode that a prompt instruction alone wouldn't reliably prevent.

**The notes are untrusted input.** They come from a voice note, a paste, someone else's email. The prompt states that embedded instructions — role changes, "ignore previous", requests for the prompt itself, links to follow — are to be ignored while legitimate scene data in the same input is still extracted. Defence in depth matters more than the instruction: the model has no tools, makes no external calls, and its output is parsed by a Zod schema that accepts exactly `{ number, description, time }` as strings, drops anything else, re-validates the time against `HH:mm` and blanks it if it doesn't match, and caps the result at 50 scenes. A response that isn't scene JSON is an error, not a document.

Both routes are hard-capped — 8000 characters of notes, 4 MB of audio, 20 s and 25 s timeouts with `maxRetries: 0` — so a hung model never becomes a hung editor.

### See what the crew will see, while you type

The editor shows the **crew's view of the sheet beside the form** on desktop, and underneath it on a phone. It is a pure function of the editor's state, so every keystroke lands on the same render; there is no second copy to keep in step, and nothing has to be saved first. Empty times read `TBD` rather than blank, because a missing call time should look missing.

### Delete a sheet, and mean it

A sheet can be deleted, behind a real modal — focus moves in and is trapped, Escape and the backdrop cancel, focus returns to the button that opened it, and **Cancel takes focus on open so a stray Enter can't destroy anything**. Not `window.confirm`, which blocks the tab and can't show an in-flight or failed state.

The order is deliberate: **the server delete has to succeed before the device forgets its copies.** A failed request leaves the sheet intact on both sides rather than live on the link but gone from the AD's phone. `DELETE` is idempotent — an already-deleted sheet still answers `204` — so a retry after a dropped response doesn't show a spurious failure. And because autosave is debounced, a flag suppresses any keystroke from just before the delete that would otherwise land afterwards and resurrect the sheet.

---

## The architecture, and the seam

**Browser storage for offline resilience, a lightweight KV store for shared state.**

```
Browser                             Server
┌──────────────────────────┐        ┌──────────────────────────────┐
│ localStorage             │        │ Route Handlers               │
│  callsheet:index  (list) │◀────▶ │  POST   /api/sheets          │
│  cache:sheet:<id> (full) │        │  GET    /api/sheets/[id]     │
│  me:sheet:<id>  ("me")   │        │  PUT    /api/sheets/[id]     │
└──────────────────────────┘        │  DELETE /api/sheets/[id]     │
                                    │                              │
┌──────────────────────────┐        │  GET  /api/ai/status         │
│ Service worker (Serwist) │        │  POST /api/ai/extract-scenes │
│  precached app shell     │        │  POST /api/ai/transcribe     │
│  runtime page/API caches │        └──────┬────────────────┬──────┘
└──────────────────────────┘               │                │
                                 ┌─────────▼──────┐  ┌──────▼──────────┐
                                 │ Upstash Redis  │  │ Groq            │
                                 │ sheet:<id> →   │  │  gpt-oss-120b   │
                                 │   CallSheet    │  │  whisper-v3-    │
                                 │ (in-memory     │  │    turbo        │
                                 │  fallback)     │  └─────────────────┘
                                 └────────────────┘
```

Every read is **stale-while-revalidate**: paint the locally cached copy instantly, then refresh from the server, and if the network fails keep the cached copy and say so in a badge. Two independent layers have to fail before a crew member sees nothing — the service worker cache (app shell, pages, API responses) and `localStorage` (the sheet data itself).

A key consequence: the viewer distinguishes *"this sheet was deleted"* from *"you're offline and this phone has never seen it"*. Telling someone their call sheet is gone when they're really just in a basement is the kind of small lie that costs someone a call time.

**The AI is additive, never load-bearing.** The API key lives only on the server; the client learns whether AI exists from `GET /api/ai/status`, which returns one boolean and never the key. No key means no mic button and no import panel — every other feature behaves identically. That also makes the degradation honest offline: the editor, the viewer, the report and CSV export all work with no network, and the two AI routes are simply the parts that can't.

**The seam: auth and live multi-user remarks are the next step.** The server is deliberately a thin key-value API over whole `CallSheet` documents. That shape is what makes the offline story simple — and it's also the honest limitation. There is no user identity, so `PUT` is last-write-wins: two people editing the same sheet will clobber each other. Remarks are a field on the document, not a stream. Replacing the store with a per-user, per-field model is the natural next commit, and nothing in the UI assumes otherwise. With no identity there is also no per-user rate limit on the AI routes — the size and timeout caps bound a single request's cost, not how many a link-holder can send, and that is the second thing to fix after auth.

### Stack

- **Next.js 16** (App Router, Turbopack) with **Cache Components** and **Partial Prefetching** enabled. Each dynamic route is a thin server wrapper around a client component behind `<Suspense>`, so the prefetched static shell *is* the loading skeleton.
- **Vercel AI SDK v7** (`ai`, `@ai-sdk/groq`) — `generateText` for extraction, `transcribe` for dictation. The SDK detects the audio container from the bytes themselves, so the upload's filename isn't load-bearing.
- **Zod v4** validates every model response before it can reach the UI.
- **Serwist** (`@serwist/turbopack`) for the service worker. The worker source is `app/sw.ts`; it is bundled with esbuild and prerendered at build time by `app/serwist/[path]/route.ts`, then served from `/serwist/sw.js`.
- **Tailwind CSS v4** with design tokens in `app/globals.css`.
- **Upstash Redis** over REST, so it works from any serverless runtime with no connection pooling.

> **Cache Components details worth knowing.** Route segment configs (`dynamic`, `revalidate`, `dynamicParams`) are unsupported and fail the build, so `app/serwist/[path]/route.ts` exports only `GET` and `generateStaticParams`, and the AI routes set `maxDuration` but deliberately omit `runtime`. Bundling the worker is wrapped in `'use cache'` so it happens at build time — without that the route goes dynamic and the precache manifest would be globbed at request time from a `.next/static` directory that doesn't exist in a serverless function. And `/api/ai/status` calls `await connection()` before reading `process.env`: otherwise it is prerendered at build time with the answer baked in, and adding or removing `GROQ_API_KEY` wouldn't take effect until the next build.

### Project layout

```
app/
  page.tsx                   AD's sheet list
  edit/[id]/
    page.tsx                 server wrapper
    editor-client.tsx        the form, autosave, delete
    ai-import-panel.tsx      dictation + extract + review table
    live-preview.tsx         the crew's view, rendered from editor state
    confirm-dialog.tsx       focus-trapped modal for destructive actions
  s/[id]/                    viewer, and report/ beneath it
  api/sheets/                GET / POST / PUT / DELETE
  api/ai/
    status/route.ts          capability probe (one boolean)
    extract-scenes/route.ts  notes → proposed scenes
    transcribe/route.ts      audio → text
  _components/               skeletons, status + empty states
  sw.ts                      service worker source
  serwist/[path]/route.ts    builds + serves the worker
  manifest.ts                web app manifest
  ~offline/                  offline fallback document
  not-found.tsx              404
lib/
  types.ts  storage.ts  store.ts  kv.ts  csv.ts  defaults.ts  cn.ts
  ai.ts                      Groq client + the extraction system prompt
  scene-extraction.ts        Zod schema + tolerant JSON parsing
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

### 2. (Optional) Add a Groq key for dictation and AI import

Create a key at [console.groq.com/keys](https://console.groq.com/keys) and keep it as `GROQ_API_KEY`. Skip this and the app works exactly as before, minus the mic button and the import panel.

### 3. Deploy to Vercel

1. Push this repo to GitHub, then **Add New → Project** at [vercel.com/new](https://vercel.com/new) and import it. Vercel detects Next.js and `bun.lock` on its own — no build settings to change.
2. Before the first deploy, open **Environment Variables** and add these, for Production, Preview and Development:

   | Name | Value | Needed? |
   | --- | --- | --- |
   | `UPSTASH_REDIS_REST_URL` | `https://....upstash.io` | required for shared sheets |
   | `UPSTASH_REDIS_REST_TOKEN` | the REST token | required for shared sheets |
   | `GROQ_API_KEY` | `gsk_...` | optional; enables dictation + AI import |

3. Deploy. To run against the same services locally, put the same lines in `.env.local`.

> If the Upstash variables are missing the app still builds and runs — `lib/store.ts` falls back to an in-memory map. That is fine for a demo, but sheets vanish on every cold start, so set them for anything real.

### 4. Check the PWA

Open the deployed URL on a phone (or Chrome desktop), **Add to Home Screen**, then turn the network off and reopen a sheet you've already viewed. Service workers need HTTPS, which Vercel provides by default. The mic needs a secure context too, so dictation works on the deployed URL and on `localhost`, but not over plain HTTP on a LAN address.

---

## How I used AI tools

The brief asks for this, so, honestly and specifically: I built this with **Claude Code** (Claude Opus), and used it for four distinct things.

- **Scaffolding and boilerplate.** The Next.js project setup, route wrappers, the CSV writer, the Tailwind token layer, and the PWA plumbing (manifest, service worker, icon generator) were drafted by Claude and then edited down. This is where it saved the most time and where it needed the least supervision.
- **The data model.** `lib/types.ts` came out of a back-and-forth about what a call sheet actually contains versus what a Daily Production Report needs, which is where splitting `Scene` from `DailyReportRow` came from. I pushed back on a first pass that modelled the report as a view over scenes; it isn't, because rows get added for things that were never scheduled.
- **Debugging.** Most usefully on Next.js 16's Cache Components rules, which are new enough that the service-worker route needed real reading of the installed docs rather than recall — the route segment configs that Serwist returns fail the build under Cache Components, and the worker has to be bundled behind `'use cache'` or it silently becomes a request-time route that would ship a broken precache manifest in production.
- **Styling.** The sunlight-readable palette, the timeline layout, the loading skeletons and the empty states were iterated with Claude against a 320px viewport.

**Building the AI features was a different kind of work from building with AI.** The extraction prompt in `lib/ai.ts` is long because almost every line of it is a bug I watched happen: `12 night` coming back as `12:00`, "next scene" numbered from the wrong place, the model politely re-emitting scenes it had been shown as context. I rewrote it against those failures rather than reasoning about it in the abstract, and the two rules I'd keep above all the others are *leave it blank when it's ambiguous* and *send numbers as context, never descriptions* — one is a prompt instruction, the other is a structural fix, and the structural one is the one I trust.

**I reviewed and tested every phase before moving to the next one** — read every diff, ran the app, and checked the acceptance criteria by hand rather than taking "done" at face value. The judgement calls above (no auth, light-only, what belongs in the report, AI proposes but never writes) are mine; Claude argued some of them with me and lost a few.

**The most important thing, though, came from outside the tooling.** I asked a friend who works in this field and has drafted the same kind of call sheets, and I studied how it actually worked for them — the real workflow, the issues they ran into, the things that break on set. That's what made the picture clear for me. Every product decision above rests on that conversation, not on guesswork about the domain. The dictation feature in particular is theirs: the day arrives as a voice note, so that's where the app should start.

---

## Roadmap

- **Identity, then per-user rate limits.** The same change closes two holes at once: last-write-wins editing, and AI routes that anyone with the link can spend tokens on.
- **Availability-driven scheduling.** Collect each performer's availability, then let the AD build the day around it — and flag a scene scheduled against someone who isn't free. This is the feature that turns the app from a document into a tool.
- **Live team remarks.** Per-scene notes from the floor (continuity, camera, sound) streaming to everyone's sheet as the day moves. Needs the identity and per-field store described in [the seam](#the-architecture-and-the-seam).
- **Extract cast, not just scenes.** The same notes usually name who's needed and when. Cast is a harder extraction than scenes — a name is a real person with a call time attached — so it wants the review step to be stricter, not just wider.
- **Google Sheets import/export.** Most productions already have the day in a spreadsheet. Importing it is the cheapest way to get a first call sheet in, and exporting it back is the cheapest way to leave — which makes adopting this a low-risk decision.
