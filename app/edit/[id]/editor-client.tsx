'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { nanoid } from 'nanoid';
import type {
  CallSheet,
  CastMember,
  Scene,
  SceneStatus,
  ShootDay,
} from '@/lib/types';
import { cacheSheet, getCachedSheet, saveLocalSheetMeta } from '@/lib/storage';

const inputBase =
  'w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-base text-foreground placeholder:text-muted/60 focus:border-accent';
const labelBase = 'block text-sm font-medium text-muted mb-1';
const SCENE_STATUSES: SceneStatus[] = ['scheduled', 'shot', 'cut'];

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className={labelBase}>{label}</span>
      {children}
    </label>
  );
}

export default function EditorClient({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  const [sheet, setSheet] = useState<CallSheet | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'notfound'>(
    'loading'
  );
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2500);
  }, []);

  // Load: prefer the newest of server vs. locally-cached (unsaved) copy.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const cached = getCachedSheet(id);
      let server: CallSheet | null = null;
      try {
        const res = await fetch(`/api/sheets/${id}`);
        if (res.ok) server = (await res.json()) as CallSheet;
      } catch {
        // offline — fall back to cache below
      }
      if (cancelled) return;

      let chosen: CallSheet | null = server;
      if (cached && (!server || cached.updatedAt >= server.updatedAt)) {
        chosen = cached;
      }

      if (chosen) {
        setSheet(chosen);
        setStatus('ready');
      } else {
        setStatus('notfound');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Debounced autosave to the offline cache so work survives a refresh.
  useEffect(() => {
    if (!sheet) return;
    const working: CallSheet = { ...sheet, updatedAt: Date.now() };
    const t = setTimeout(() => {
      cacheSheet(working);
      saveLocalSheetMeta(working);
    }, 500);
    return () => clearTimeout(t);
  }, [sheet]);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    []
  );

  // ----- mutation helpers -----
  const patchShoot = (patch: Partial<ShootDay>) =>
    setSheet((s) => (s ? { ...s, shoot: { ...s.shoot, ...patch } } : s));

  const addScene = () =>
    setSheet((s) =>
      s
        ? {
            ...s,
            scenes: [
              ...s.scenes,
              {
                id: nanoid(6),
                number: '',
                description: '',
                time: '',
                status: 'scheduled',
              },
            ],
          }
        : s
    );

  const updateScene = (sid: string, patch: Partial<Scene>) =>
    setSheet((s) =>
      s
        ? {
            ...s,
            scenes: s.scenes.map((sc) =>
              sc.id === sid ? { ...sc, ...patch } : sc
            ),
          }
        : s
    );

  const removeScene = (sid: string) =>
    setSheet((s) =>
      s ? { ...s, scenes: s.scenes.filter((sc) => sc.id !== sid) } : s
    );

  const addCast = () =>
    setSheet((s) =>
      s
        ? {
            ...s,
            cast: [
              ...s.cast,
              { id: nanoid(6), name: '', character: '', callTime: '' },
            ],
          }
        : s
    );

  const updateCast = (cid: string, patch: Partial<CastMember>) =>
    setSheet((s) =>
      s
        ? {
            ...s,
            cast: s.cast.map((c) => (c.id === cid ? { ...c, ...patch } : c)),
          }
        : s
    );

  const removeCast = (cid: string) =>
    setSheet((s) =>
      s ? { ...s, cast: s.cast.filter((c) => c.id !== cid) } : s
    );

  // ----- actions -----
  async function save() {
    if (!sheet) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/sheets/${id}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(sheet),
      });
      if (!res.ok) throw new Error('save failed');
      const updated = (await res.json()) as CallSheet;
      setSheet(updated);
      cacheSheet(updated);
      saveLocalSheetMeta(updated);
      flashToast('Saved ✓');
    } catch {
      // Still persisted locally by autosave; tell the user it is offline.
      flashToast('Offline — saved on this device');
    } finally {
      setSaving(false);
    }
  }

  async function share() {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/s/${id}`;
    try {
      await navigator.clipboard.writeText(url);
      flashToast('Link copied');
    } catch {
      flashToast(url);
    }
  }

  if (status === 'loading') {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10 text-muted">
        Loading…
      </main>
    );
  }

  if (status === 'notfound' || !sheet) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-bold">Call sheet not found</h1>
        <p className="mt-2 text-muted">
          It may have been removed, or you&apos;re offline with no cached copy.
        </p>
        <Link href="/" className="mt-4 inline-block font-semibold text-accent">
          ← Back to all call sheets
        </Link>
      </main>
    );
  }

  const { shoot, scenes, cast } = sheet;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-28 pt-6">
      <div className="mb-5 flex items-center justify-between">
        <Link href="/" className="font-semibold text-accent">
          ← All sheets
        </Link>
        <span className="text-sm text-muted">v{sheet.version}</span>
      </div>

      {/* Shoot day */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <h2 className="mb-4 text-lg font-bold">Shoot day</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Title">
              <input
                className={inputBase}
                value={shoot.title}
                placeholder="Day 4 — Rooftop"
                onChange={(e) => patchShoot({ title: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Date">
            <input
              type="date"
              className={inputBase}
              value={shoot.date}
              onChange={(e) => patchShoot({ date: e.target.value })}
            />
          </Field>
          <Field label="General call time">
            <input
              type="time"
              className={inputBase}
              value={shoot.generalCallTime}
              onChange={(e) =>
                patchShoot({ generalCallTime: e.target.value })
              }
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Location">
              <input
                className={inputBase}
                value={shoot.location}
                placeholder="123 Rooftop Ave, Downtown"
                onChange={(e) => patchShoot({ location: e.target.value })}
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Map URL (optional)">
              <input
                type="url"
                inputMode="url"
                className={inputBase}
                value={shoot.locationMapUrl ?? ''}
                placeholder="https://maps.google.com/…"
                onChange={(e) =>
                  patchShoot({ locationMapUrl: e.target.value })
                }
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Notes (optional)">
              <textarea
                className={`${inputBase} min-h-[80px] resize-y`}
                value={shoot.notes ?? ''}
                placeholder="Parking, weather cover, anything crew should know…"
                onChange={(e) => patchShoot({ notes: e.target.value })}
              />
            </Field>
          </div>
        </div>
      </section>

      {/* Scenes */}
      <section className="mt-6 rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">
            Scenes{' '}
            <span className="font-normal text-muted">({scenes.length})</span>
          </h2>
          <button
            type="button"
            onClick={addScene}
            className="rounded-lg border border-accent px-3 py-2 font-semibold text-accent active:scale-[0.98]"
          >
            + Add scene
          </button>
        </div>

        {scenes.length === 0 ? (
          <p className="text-muted">No scenes yet.</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {scenes.map((sc) => (
              <li
                key={sc.id}
                className="rounded-xl border border-border bg-background/60 p-4"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
                  <div className="sm:col-span-1">
                    <Field label="Scene #">
                      <input
                        className={inputBase}
                        value={sc.number}
                        placeholder="12A"
                        onChange={(e) =>
                          updateScene(sc.id, { number: e.target.value })
                        }
                      />
                    </Field>
                  </div>
                  <div className="sm:col-span-2">
                    <Field label="Time">
                      <input
                        type="time"
                        className={inputBase}
                        value={sc.time}
                        onChange={(e) =>
                          updateScene(sc.id, { time: e.target.value })
                        }
                      />
                    </Field>
                  </div>
                  <div className="sm:col-span-3">
                    <Field label="Status">
                      <select
                        className={inputBase}
                        value={sc.status}
                        onChange={(e) =>
                          updateScene(sc.id, {
                            status: e.target.value as SceneStatus,
                          })
                        }
                      >
                        {SCENE_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st[0].toUpperCase() + st.slice(1)}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <div className="sm:col-span-6">
                    <Field label="Description">
                      <input
                        className={inputBase}
                        value={sc.description}
                        placeholder="INT. Office — the confrontation"
                        onChange={(e) =>
                          updateScene(sc.id, { description: e.target.value })
                        }
                      />
                    </Field>
                  </div>
                  <div className="sm:col-span-4">
                    <Field label="Remarks (optional)">
                      <input
                        className={inputBase}
                        value={sc.remarks ?? ''}
                        onChange={(e) =>
                          updateScene(sc.id, { remarks: e.target.value })
                        }
                      />
                    </Field>
                  </div>
                  <div className="sm:col-span-2">
                    <Field label="OK takes">
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        className={inputBase}
                        value={sc.okTakes ?? ''}
                        onChange={(e) =>
                          updateScene(sc.id, {
                            okTakes:
                              e.target.value === ''
                                ? undefined
                                : Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                  </div>
                </div>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeScene(sc.id)}
                    className="min-h-[44px] rounded-lg px-3 font-medium text-danger active:scale-[0.98]"
                  >
                    Remove scene
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Cast */}
      <section className="mt-6 rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">
            Cast <span className="font-normal text-muted">({cast.length})</span>
          </h2>
          <button
            type="button"
            onClick={addCast}
            className="rounded-lg border border-accent px-3 py-2 font-semibold text-accent active:scale-[0.98]"
          >
            + Add cast
          </button>
        </div>

        {cast.length === 0 ? (
          <p className="text-muted">No cast yet.</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {cast.map((c) => (
              <li
                key={c.id}
                className="rounded-xl border border-border bg-background/60 p-4"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
                  <div className="sm:col-span-3">
                    <Field label="Name">
                      <input
                        className={inputBase}
                        value={c.name}
                        placeholder="Jane Doe"
                        onChange={(e) =>
                          updateCast(c.id, { name: e.target.value })
                        }
                      />
                    </Field>
                  </div>
                  <div className="sm:col-span-3">
                    <Field label="Character">
                      <input
                        className={inputBase}
                        value={c.character}
                        placeholder="Detective Ray"
                        onChange={(e) =>
                          updateCast(c.id, { character: e.target.value })
                        }
                      />
                    </Field>
                  </div>
                  <div className="sm:col-span-3">
                    <Field label="Call time">
                      <input
                        type="time"
                        className={inputBase}
                        value={c.callTime}
                        onChange={(e) =>
                          updateCast(c.id, { callTime: e.target.value })
                        }
                      />
                    </Field>
                  </div>
                </div>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeCast(c.id)}
                    className="min-h-[44px] rounded-lg px-3 font-medium text-danger active:scale-[0.98]"
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Sticky action bar */}
      <div className="fixed inset-x-0 bottom-0 border-t border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-3">
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="min-h-[44px] flex-1 rounded-xl bg-accent px-5 text-lg font-semibold text-white active:scale-[0.99] hover:bg-accent-strong disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            type="button"
            onClick={share}
            className="min-h-[44px] rounded-xl border border-border px-5 font-semibold text-foreground active:scale-[0.99]"
          >
            Share
          </button>
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </main>
  );
}
