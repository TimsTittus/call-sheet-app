'use client';

import { useEffect, useState } from 'react';

/** One scene as proposed by the model — the shape /api/ai/extract-scenes returns. */
export interface ExtractedScene {
  number: string;
  description: string;
  time: string;
}

/** A proposed scene plus a local key, so rows stay stable while being edited. */
interface ReviewRow extends ExtractedScene {
  rowId: string;
}

const inputBase =
  'w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-base text-foreground placeholder:text-muted/60 focus:border-accent';

const PLACEHOLDER = `Scene 1 - Hero enters the office at 8 AM
Scene 2A - Restaurant conversation at 10:30 AM
Scene 5 - Outdoor action sequence at 2 PM`;

let rowSeq = 0;
const nextRowId = () => `r${rowSeq++}`;

/**
 * "Import scenes with AI": the AD pastes a messy scene list, the model proposes
 * structured scenes, and the AD corrects them before any of it reaches the sheet.
 *
 * The model only ever proposes. Nothing is written until the user presses the
 * import button, and importing appends — it never touches existing scenes.
 */
export default function AiImportPanel({
  onImport,
  currentScenes = [],
}: {
  onImport: (scenes: ExtractedScene[]) => void;
  /** The sheet's current scenes — sent as numbering context only ({ number }). */
  currentScenes?: { number: string }[];
}) {
  // null while we don't yet know, so the button doesn't flash in and out.
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<ReviewRow[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/ai/status');
        const data = (await res.json()) as { enabled?: boolean };
        if (!cancelled) setEnabled(!!data.enabled);
      } catch {
        // No status, no AI button. Every other feature is unaffected.
        if (!cancelled) setEnabled(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function reset() {
    setOpen(false);
    setText('');
    setRows(null);
    setError(null);
    setBusy(false);
  }

  async function extract() {
    setBusy(true);
    setError(null);
    setRows(null);
    try {
      const res = await fetch('/api/ai/extract-scenes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          recentScenes: currentScenes.map((s) => ({ number: s.number })),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        scenes?: ExtractedScene[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? 'Could not reach the AI service.');
        return;
      }
      const found = data.scenes ?? [];
      if (found.length === 0) {
        setError('No scenes found in that text. Edit it and try again.');
        return;
      }
      setRows(found.map((s) => ({ ...s, rowId: nextRowId() })));
    } catch {
      setError('Could not reach the AI service. Check your connection.');
    } finally {
      setBusy(false);
    }
  }

  function updateRow(rowId: string, patch: Partial<ExtractedScene>) {
    setRows((rs) =>
      rs ? rs.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)) : rs
    );
  }

  function removeRow(rowId: string) {
    setRows((rs) => (rs ? rs.filter((r) => r.rowId !== rowId) : rs));
  }

  function importRows() {
    if (!rows || rows.length === 0) return;
    onImport(rows.map(({ number, description, time }) => ({
      number,
      description,
      time,
    })));
    reset();
  }

  if (enabled === null) return null;

  if (!enabled)
    return (
      <p className="mt-4 text-sm text-muted">
        Add a <code>GROQ_API_KEY</code> to enable AI import.
      </p>
    );

  if (!open)
    return (
      <div className="mt-4">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="min-h-[44px] rounded-lg border border-border px-3 font-semibold text-muted active:scale-[0.98]"
        >
          Import scenes with AI
        </button>
      </div>
    );

  return (
    <div className="mt-4 rounded-xl border border-border bg-background/60 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-base font-bold">Import scenes with AI</h3>
        <button
          type="button"
          onClick={reset}
          aria-label="Close AI import"
          className="min-h-[44px] px-2 font-medium text-muted active:scale-[0.98]"
        >
          Close
        </button>
      </div>

      <textarea
        className={`${inputBase} min-h-[120px] font-mono text-sm`}
        value={text}
        placeholder={PLACEHOLDER}
        onChange={(e) => setText(e.target.value)}
      />
      <p className="mt-2 text-xs text-muted">
        Only the text you paste is sent to the AI provider.
      </p>

      <div className="mt-3">
        <button
          type="button"
          onClick={extract}
          disabled={busy || text.trim() === ''}
          className="min-h-[44px] rounded-lg border border-accent px-3 font-semibold text-accent active:scale-[0.98] disabled:opacity-50"
        >
          {busy ? 'Reading notes…' : 'Extract'}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-danger">
          {error}
        </p>
      )}

      {rows && (
        <div className="mt-4">
          <h4 className="mb-2 text-sm font-bold">
            Review and correct before importing.
          </h4>

          {rows.length === 0 ? (
            <p className="text-sm text-muted">
              Every proposed scene was removed. Extract again to start over.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {rows.map((r) => (
                <li
                  key={r.rowId}
                  className="rounded-lg border border-border bg-surface p-3"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-6">
                    <div className="sm:col-span-1">
                      <input
                        className={inputBase}
                        value={r.number}
                        placeholder="12A"
                        aria-label="Scene number"
                        onChange={(e) =>
                          updateRow(r.rowId, { number: e.target.value })
                        }
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="time"
                        className={inputBase}
                        value={r.time}
                        aria-label="Scene time"
                        onChange={(e) =>
                          updateRow(r.rowId, { time: e.target.value })
                        }
                      />
                    </div>
                    <div className="sm:col-span-3 flex items-center gap-2">
                      <input
                        className={inputBase}
                        value={r.description}
                        placeholder="INT. Office — the confrontation"
                        aria-label="Scene description"
                        onChange={(e) =>
                          updateRow(r.rowId, { description: e.target.value })
                        }
                      />
                      <button
                        type="button"
                        onClick={() => removeRow(r.rowId)}
                        aria-label={`Remove proposed scene ${r.number || r.description || ''}`.trim()}
                        className="min-h-[44px] shrink-0 px-2 text-lg font-medium text-danger active:scale-[0.98]"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {rows.length > 0 && (
            <div className="mt-3">
              <button
                type="button"
                onClick={importRows}
                className="min-h-[44px] rounded-lg bg-accent px-4 font-semibold text-white active:scale-[0.98] hover:bg-accent-strong"
              >
                Add {rows.length} {rows.length === 1 ? 'scene' : 'scenes'} to
                sheet
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
