import type { CallSheet, LocalSheetMeta } from './types';

/**
 * Typed localStorage helpers. Every function is SSR-safe: it checks for
 * `window` and swallows errors (quota, private mode, disabled storage) so a
 * storage failure never crashes a render or an event handler.
 */

const INDEX_KEY = 'callsheet:index';
const INDEX_EVENT = 'callsheet:index-changed';
const cacheKey = (id: string) => `cache:sheet:${id}`;

const hasWindow = () => typeof window !== 'undefined';

function readJSON<T>(storageKey: string, fallback: T): T {
  if (!hasWindow()) return fallback;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJSON(storageKey: string, value: unknown): void {
  if (!hasWindow()) return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(value));
  } catch {
    // ignore quota / private-mode errors
  }
}

function notifyIndexChanged(): void {
  if (!hasWindow()) return;
  window.dispatchEvent(new Event(INDEX_EVENT));
}

/** All locally known sheets, most recently edited first. */
export function listLocalSheets(): LocalSheetMeta[] {
  const list = readJSON<LocalSheetMeta[]>(INDEX_KEY, []);
  return [...list].sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Upsert the index entry for a sheet (title + updatedAt). */
export function saveLocalSheetMeta(sheet: CallSheet): void {
  const meta: LocalSheetMeta = {
    id: sheet.id,
    title: sheet.shoot.title,
    updatedAt: sheet.updatedAt,
  };
  const list = readJSON<LocalSheetMeta[]>(INDEX_KEY, []);
  const next = list.filter((m) => m.id !== meta.id);
  next.push(meta);
  writeJSON(INDEX_KEY, next);
  notifyIndexChanged();
}

/** Remove a sheet from the local index (does not touch its cached copy). */
export function removeLocalSheetMeta(id: string): void {
  const list = readJSON<LocalSheetMeta[]>(INDEX_KEY, []);
  writeJSON(
    INDEX_KEY,
    list.filter((m) => m.id !== id)
  );
  notifyIndexChanged();
}

/** Cache a full sheet for offline use, keyed `cache:sheet:${id}`. */
export function cacheSheet(sheet: CallSheet): void {
  writeJSON(cacheKey(sheet.id), sheet);
}

/** Read a cached sheet, or null if none / unavailable. */
export function getCachedSheet(id: string): CallSheet | null {
  return readJSON<CallSheet | null>(cacheKey(id), null);
}

/** Drop a sheet's cached copy. */
export function removeCachedSheet(id: string): void {
  if (!hasWindow()) return;
  try {
    window.localStorage.removeItem(cacheKey(id));
  } catch {
    // ignore private-mode / disabled-storage errors
  }
}

/**
 * Forget a sheet on this device: both its cached copy and its entry in the
 * list. Used after the sheet has been deleted on the server — leaving either
 * behind would resurrect it in "My call sheets" or in the editor's load, which
 * prefers whichever copy is newer.
 */
export function forgetLocalSheet(id: string): void {
  removeCachedSheet(id);
  removeLocalSheetMeta(id);
}

// useSyncExternalStore adapter for the "My call sheets" list.
// Reading localStorage this way (not in an effect) avoids hydration gaps and
// keeps the list reactive to changes from this tab or another one.

const EMPTY_LIST: LocalSheetMeta[] = [];
let snapshotRaw: string | null = null;
let snapshotValue: LocalSheetMeta[] = EMPTY_LIST;

export function subscribeLocalSheets(onChange: () => void): () => void {
  if (!hasWindow()) return () => {};
  window.addEventListener(INDEX_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(INDEX_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/**
 * Cached snapshot: returns the same array reference until the stored JSON
 * actually changes, which useSyncExternalStore requires to avoid loops.
 */
export function getLocalSheetsSnapshot(): LocalSheetMeta[] {
  if (!hasWindow()) return EMPTY_LIST;
  const raw = window.localStorage.getItem(INDEX_KEY) ?? '[]';
  if (raw !== snapshotRaw) {
    snapshotRaw = raw;
    try {
      snapshotValue = (JSON.parse(raw) as LocalSheetMeta[]).sort(
        (a, b) => b.updatedAt - a.updatedAt
      );
    } catch {
      snapshotValue = EMPTY_LIST;
    }
  }
  return snapshotValue;
}

/** Server/first-paint snapshot — always the stable empty list. */
export function getServerLocalSheetsSnapshot(): LocalSheetMeta[] {
  return EMPTY_LIST;
}
