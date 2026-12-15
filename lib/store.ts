import { redis } from './kv';
import type { CallSheet } from './types';

/**
 * Server-side persistence for CallSheet objects.
 *
 * In production, sheets live in Upstash Redis under the key `sheet:${id}`.
 * When the Upstash env vars are not configured (e.g. local dev before deploy),
 * we fall back to an in-memory store so the full API round-trip still works.
 * The in-memory map is attached to globalThis so it survives dev HMR reloads.
 */

const hasRedis = Boolean(
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
);

const globalForStore = globalThis as unknown as {
  __callSheetMemStore?: Map<string, CallSheet>;
};

const memStore: Map<string, CallSheet> =
  globalForStore.__callSheetMemStore ??
  (globalForStore.__callSheetMemStore = new Map<string, CallSheet>());

const key = (id: string) => `sheet:${id}`;

export async function readSheet(id: string): Promise<CallSheet | null> {
  if (!hasRedis) {
    return memStore.get(id) ?? null;
  }
  const sheet = await redis.get<CallSheet>(key(id));
  return sheet ?? null;
}

export async function writeSheet(sheet: CallSheet): Promise<void> {
  if (!hasRedis) {
    memStore.set(sheet.id, sheet);
    return;
  }
  await redis.set(key(sheet.id), sheet);
}

/**
 * Remove a sheet for good. Deleting one that isn't there is not an error:
 * both backends treat it as a no-op, which keeps DELETE idempotent.
 */
export async function deleteSheet(id: string): Promise<void> {
  if (!hasRedis) {
    memStore.delete(id);
    return;
  }
  await redis.del(key(id));
}
