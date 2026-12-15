'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { nanoid } from 'nanoid';
import type {
  CallSheet,
  CastMember,
  DailyReport,
  DailyReportRow,
  Scene,
  SceneStatus,
  ShootDay,
} from '@/lib/types';
import {
  cacheSheet,
  forgetLocalSheet,
  getCachedSheet,
  saveLocalSheetMeta,
} from '@/lib/storage';
import { EditorSkeleton } from '@/app/_components/skeletons';
import { EmptyState, StatusScreen } from '@/app/_components/status-screen';
import AiImportPanel, { type ExtractedScene } from './ai-import-panel';
import ConfirmDialog from './confirm-dialog';
import LivePreview from './live-preview';

const inputBase =
  'w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-base text-foreground placeholder:text-muted/60 focus:border-accent';
const labelBase = 'block text-sm font-medium text-muted mb-1';
const SCENE_STATUSES: SceneStatus[] = ['scheduled', 'shot', 'cut'];

/** A report that exists but holds nothing — the base every patch spreads over. */
const BLANK_REPORT: DailyReport = {
  rows: [],
  hardDiskNumber: '',
  generalRemarks: '',
};

/** Stored sheets are plain JSON, so normalise the report before editing it. */
function reportOf(sheet: CallSheet): DailyReport {
  return { ...BLANK_REPORT, ...sheet.dailyReport };
}

/** True when the sheet already carries report data worth showing unfolded. */
function reportHasContent(sheet: CallSheet): boolean {
  const r = reportOf(sheet);
  return (
    r.rows.length > 0 ||
    r.hardDiskNumber.trim() !== '' ||
    (r.generalRemarks ?? '').trim() !== ''
  );
}

function blankReportRow(): DailyReportRow {
  return {
    id: nanoid(6),
    sceneNumber: '',
    description: '',
    artists: '',
    shotNumber: '',
  };
}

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
  const router = useRouter();

  const [sheet, setSheet] = useState<CallSheet | null>(null);
  const [status, setStatus] = useState<
    'loading' | 'ready' | 'notfound' | 'offline'
  >('loading');
  const [saving, setSaving] = useState(false);
  // The daily report is folded away until the AD needs it (or already has one).
  const [reportOpen, setReportOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Delete: the confirmation, the request in flight, and a failure to show.
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  /**
   * Set once the sheet has been deleted. The autosave below is debounced, so a
   * keystroke from just before the delete could otherwise land afterwards and
   * write the sheet straight back into local storage.
   */
  const deletedRef = useRef(false);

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
      // Tracks *why* there is no server copy: a dead network and a deleted
      // sheet need different words on screen.
      let networkFailed = false;
      try {
        const res = await fetch(`/api/sheets/${id}`);
        if (res.ok) server = (await res.json()) as CallSheet;
      } catch {
        networkFailed = true;
      }
      if (cancelled) return;

      let chosen: CallSheet | null = server;
      if (cached && (!server || cached.updatedAt >= server.updatedAt)) {
        chosen = cached;
      }

      if (chosen) {
        setSheet(chosen);
        setReportOpen(reportHasContent(chosen));
        setStatus('ready');
      } else {
        setStatus(networkFailed ? 'offline' : 'notfound');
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
      if (deletedRef.current) return;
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

  /**
   * Append AI-proposed scenes the user has already reviewed. Appends only —
   * existing scenes keep their ids and their place, and nothing is saved until
   * the user presses Save.
   */
  const importScenes = (incoming: ExtractedScene[]) => {
    if (incoming.length === 0) return;
    setSheet((s) =>
      s
        ? {
          ...s,
          scenes: [
            ...s.scenes,
            ...incoming.map((sc) => ({
              id: nanoid(6),
              number: sc.number,
              description: sc.description,
              time: sc.time,
              status: 'scheduled' as SceneStatus,
            })),
          ],
        }
        : s
    );
    flashToast(
      `Added ${incoming.length} scene${incoming.length === 1 ? '' : 's'}`
    );
  };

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

  const patchReport = (patch: Partial<DailyReport>) =>
    setSheet((s) =>
      s ? { ...s, dailyReport: { ...reportOf(s), ...patch } } : s
    );

  const addReportRow = () =>
    setSheet((s) => {
      if (!s) return s;
      const report = reportOf(s);
      return {
        ...s,
        dailyReport: { ...report, rows: [...report.rows, blankReportRow()] },
      };
    });

  const updateReportRow = (rid: string, patch: Partial<DailyReportRow>) =>
    setSheet((s) => {
      if (!s) return s;
      const report = reportOf(s);
      return {
        ...s,
        dailyReport: {
          ...report,
          rows: report.rows.map((r) => (r.id === rid ? { ...r, ...patch } : r)),
        },
      };
    });

  const removeReportRow = (rid: string) =>
    setSheet((s) => {
      if (!s) return s;
      const report = reportOf(s);
      return {
        ...s,
        dailyReport: {
          ...report,
          rows: report.rows.filter((r) => r.id !== rid),
        },
      };
    });

  /**
   * Pre-fill report rows from the scene list so the AD doesn't retype the day.
   * Scenes already present in the report are skipped (matched on scene number,
   * or on description for scenes with no number), so it is safe to press again
   * after adding scenes. Rows are computed outside the state updater so the
   * toast and the generated ids stay correct if React re-runs the updater.
   */
  function pullFromScenes() {
    if (!sheet) return;

    const report = reportOf(sheet);
    const seenNumbers = new Set(
      report.rows
        .map((r) => r.sceneNumber.trim().toLowerCase())
        .filter((n) => n !== '')
    );
    const seenDescriptions = new Set(
      report.rows
        .filter((r) => r.sceneNumber.trim() === '')
        .map((r) => r.description.trim().toLowerCase())
        .filter((d) => d !== '')
    );

    const added: DailyReportRow[] = [];
    for (const sc of sheet.scenes) {
      const number = sc.number.trim();
      const description = sc.description.trim();
      if (number) {
        if (seenNumbers.has(number.toLowerCase())) continue;
        seenNumbers.add(number.toLowerCase());
      } else if (description) {
        if (seenDescriptions.has(description.toLowerCase())) continue;
        seenDescriptions.add(description.toLowerCase());
      } else {
        continue; // a blank scene has nothing to pull
      }
      added.push({ ...blankReportRow(), sceneNumber: number, description });
    }

    if (added.length === 0) {
      flashToast(
        sheet.scenes.length === 0
          ? 'No scenes to pull from'
          : 'Scenes are already in the report'
      );
      return;
    }

    setSheet((s) => {
      if (!s) return s;
      const r = reportOf(s);
      return { ...s, dailyReport: { ...r, rows: [...r.rows, ...added] } };
    });
    flashToast(`Added ${added.length} row${added.length === 1 ? '' : 's'}`);
  }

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

  /**
   * Delete on the server first: only once that has succeeded do we forget the
   * device's copies, so a failed request can never leave the sheet live on the
   * link while it has vanished from this phone.
   */
  async function confirmDelete() {
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/sheets/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('delete failed');

      deletedRef.current = true;
      forgetLocalSheet(id);
      // replace, not push: Back should not return to an editor for a sheet
      // that no longer exists.
      router.replace('/');
    } catch {
      setDeleting(false);
      setDeleteError(
        "Couldn't delete this call sheet — check your connection and try again."
      );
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
    return <EditorSkeleton />;
  }

  if (status === 'offline') {
    return (
      <StatusScreen
        width="3xl"
        eyebrow="No connection"
        title="Not saved on this device"
        body="This call sheet hasn't been opened on this device yet, so there's no local copy to edit. Reconnect to load it."
      >
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-accent px-5 font-semibold text-white active:scale-[0.99] hover:bg-accent-strong"
        >
          Try again
        </button>
      </StatusScreen>
    );
  }

  if (status === 'notfound' || !sheet) {
    return (
      <StatusScreen
        width="3xl"
        eyebrow="Not found"
        title="Call sheet not found"
        body="This sheet has been removed, or the link is wrong."
      />
    );
  }

  const { shoot, scenes, cast } = sheet;
  const report = reportOf(sheet);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-28 pt-6 lg:max-w-6xl">
      <div className="mb-5 flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center font-semibold text-accent"
        >
          ← All sheets
        </Link>
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted">v{sheet.version}</span>
          <button
            type="button"
            onClick={() => {
              setDeleteError(null);
              setConfirmingDelete(true);
            }}
            className="-mr-3 inline-flex min-h-[44px] items-center rounded-lg px-3 font-semibold text-danger active:scale-[0.98]"
          >
            Delete sheet
          </button>
        </div>
      </div>

      {/*
        Desktop: the form on the left, the live preview on the right.
        Below `lg` the same two children stack, so the preview reads as the
        last section of the page — the layout is the only thing that changes.
      */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="min-w-0">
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

          <section className="mt-6 rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">
                Scenes{' '}
                <span className="font-normal text-muted">({scenes.length})</span>
              </h2>
              <button
                type="button"
                onClick={addScene}
                className="min-h-[44px] rounded-lg border border-accent px-3 font-semibold text-accent active:scale-[0.98]"
              >
                + Add scene
              </button>
            </div>

            {scenes.length === 0 ? (
              <EmptyState
                title="No scenes yet"
                hint="Add the day's scenes — number, description and the time you plan to shoot them."
              />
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

            <AiImportPanel
              onImport={importScenes}
              currentScenes={scenes.map((s) => ({ number: s.number }))}
            />
          </section>

          <section className="mt-6 rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">
                Cast <span className="font-normal text-muted">({cast.length})</span>
              </h2>
              <button
                type="button"
                onClick={addCast}
                className="min-h-[44px] rounded-lg border border-accent px-3 font-semibold text-accent active:scale-[0.98]"
              >
                + Add cast
              </button>
            </div>

            {cast.length === 0 ? (
              <EmptyState
                title="No cast yet"
                hint="Add each performer and their individual call time. They can tap “that’s me” on the shared link."
              />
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

          <section className="mt-6 rounded-2xl border border-border bg-surface shadow-sm">
            <h2>
              <button
                type="button"
                onClick={() => setReportOpen((open) => !open)}
                aria-expanded={reportOpen}
                aria-controls="daily-report-panel"
                className="flex min-h-[44px] w-full items-center gap-2 p-5 text-left"
              >
                <span className="text-lg font-bold">Daily report</span>
                <span className="font-normal text-muted">
                  ({report.rows.length} row{report.rows.length === 1 ? '' : 's'})
                </span>
                <span aria-hidden="true" className="ml-auto text-muted">
                  {reportOpen ? '\u25be' : '\u25b8'}
                </span>
              </button>
            </h2>

            {reportOpen && (
              <div
                id="daily-report-panel"
                className="border-t border-border p-5 pt-5"
              >
                {/* Media number — what the editor needs first. */}
                <div className="rounded-xl border-2 border-accent bg-accent/5 p-4">
                  <label className="block">
                    <span className="block text-sm font-bold uppercase tracking-wide text-accent-strong">
                      Hard disk / media no.
                    </span>
                    <input
                      className={`${inputBase} mt-1.5 text-xl font-bold tabular-nums`}
                      value={report.hardDiskNumber}
                      placeholder="HDD-04 / CARD-A2"
                      onChange={(e) =>
                        patchReport({ hardDiskNumber: e.target.value })
                      }
                    />
                  </label>
                  <p className="mt-2 text-sm text-muted">
                    The editors find the day&apos;s footage by this number.
                  </p>
                </div>

                <div className="mb-4 mt-6 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold">Scenes shot</h3>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={pullFromScenes}
                      className="min-h-[44px] rounded-lg border border-border px-3 font-semibold text-foreground active:scale-[0.98]"
                    >
                      Pull from scenes
                    </button>
                    <button
                      type="button"
                      onClick={addReportRow}
                      className="min-h-[44px] rounded-lg border border-accent px-3 font-semibold text-accent active:scale-[0.98]"
                    >
                      + Add row
                    </button>
                  </div>
                </div>

                {report.rows.length === 0 ? (
                  <EmptyState
                    title="No report rows yet"
                    hint="Pull them from the scene list, or add one by hand as you shoot."
                  />
                ) : (
                  <ul className="flex flex-col gap-4">
                    {report.rows.map((row) => (
                      <li
                        key={row.id}
                        className="rounded-xl border border-border bg-background/60 p-4"
                      >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
                          <div className="sm:col-span-2">
                            <Field label="Scene #">
                              <input
                                className={inputBase}
                                value={row.sceneNumber}
                                placeholder="12A"
                                onChange={(e) =>
                                  updateReportRow(row.id, {
                                    sceneNumber: e.target.value,
                                  })
                                }
                              />
                            </Field>
                          </div>
                          <div className="sm:col-span-2">
                            <Field label="Shot #">
                              <input
                                className={inputBase}
                                value={row.shotNumber}
                                placeholder="7"
                                onChange={(e) =>
                                  updateReportRow(row.id, {
                                    shotNumber: e.target.value,
                                  })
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
                                value={row.okTakes ?? ''}
                                onChange={(e) =>
                                  updateReportRow(row.id, {
                                    okTakes:
                                      e.target.value === ''
                                        ? undefined
                                        : Number(e.target.value),
                                  })
                                }
                              />
                            </Field>
                          </div>
                          <div className="sm:col-span-6">
                            <Field label="Description">
                              <input
                                className={inputBase}
                                value={row.description}
                                placeholder="INT. Office — the confrontation"
                                onChange={(e) =>
                                  updateReportRow(row.id, {
                                    description: e.target.value,
                                  })
                                }
                              />
                            </Field>
                          </div>
                          <div className="sm:col-span-6">
                            <Field label="Artists (comma-separated)">
                              <input
                                className={inputBase}
                                value={row.artists}
                                placeholder="Jane Doe, Ravi Kumar"
                                onChange={(e) =>
                                  updateReportRow(row.id, {
                                    artists: e.target.value,
                                  })
                                }
                              />
                            </Field>
                          </div>
                          <div className="sm:col-span-6">
                            <Field label="Remarks (optional)">
                              <input
                                className={inputBase}
                                value={row.remarks ?? ''}
                                placeholder="Sound unusable, retake tomorrow"
                                onChange={(e) =>
                                  updateReportRow(row.id, {
                                    remarks: e.target.value,
                                  })
                                }
                              />
                            </Field>
                          </div>
                        </div>
                        <div className="mt-3 flex justify-end">
                          <button
                            type="button"
                            onClick={() => removeReportRow(row.id)}
                            className="min-h-[44px] rounded-lg px-3 font-medium text-danger active:scale-[0.98]"
                          >
                            Remove row
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-6">
                  <Field label="General remarks (optional)">
                    <textarea
                      className={`${inputBase} min-h-[96px] resize-y`}
                      value={report.generalRemarks ?? ''}
                      placeholder="Wrapped 40 min late, rain cover used, 2 scenes carried to tomorrow…"
                      onChange={(e) =>
                        patchReport({ generalRemarks: e.target.value })
                      }
                    />
                  </Field>
                </div>

                <Link
                  href={`/s/${id}/report`}
                  className="mt-4 inline-flex min-h-[44px] items-center font-semibold text-accent"
                >
                  Open the report view →
                </Link>
              </div>
            )}
          </section>
        </div>

        {/*
          Fed straight from the editor's state, so it redraws as the AD types.
          It sticks beside the form on desktop and scrolls on its own when the
          day is long.
        */}
        <aside className="mt-6 min-w-0 lg:sticky lg:top-6 lg:mt-0 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
          <LivePreview sheet={sheet} />
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 border-t border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-3 lg:max-w-6xl lg:justify-end">
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="min-h-[44px] flex-1 rounded-xl bg-accent px-5 text-lg font-semibold text-white active:scale-[0.99] hover:bg-accent-strong disabled:opacity-60 lg:order-last lg:flex-none lg:min-w-[12rem]"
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

      <ConfirmDialog
        open={confirmingDelete}
        title="Delete this call sheet?"
        body={
          <>
            <strong className="font-semibold text-foreground">
              {shoot.title.trim() || 'Untitled call sheet'}
            </strong>{' '}
            will be removed from the server and from this device. Anyone you
            have sent the link to will no longer be able to open it. This
            can&apos;t be undone.
          </>
        }
        confirmLabel="Delete call sheet"
        busyLabel="Deleting…"
        busy={deleting}
        error={deleteError}
        onConfirm={confirmDelete}
        onCancel={() => setConfirmingDelete(false)}
      />
    </main>
  );
}
