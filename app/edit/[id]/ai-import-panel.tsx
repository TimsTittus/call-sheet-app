'use client';

import { useEffect, useRef, useState } from 'react';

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

  // Voice input. The transcript is appended to the same textarea the AD then
  // reviews and extracts, so dictating is just a faster way of typing.
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const micSupported =
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== 'undefined';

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

  /** Ends the mic capture, so the browser's recording indicator goes out. */
  function releaseMic() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  /** Stops a recording in progress and throws the audio away. */
  function cancelRecording() {
    const rec = recorderRef.current;
    if (rec) {
      // Drop the handlers first: a cancelled take must not upload or append.
      rec.ondataavailable = null;
      rec.onstop = null;
      if (rec.state === 'recording') rec.stop();
    }
    recorderRef.current = null;
    chunksRef.current = [];
    releaseMic();
    setRecording(false);
  }

  function reset() {
    cancelRecording();
    setOpen(false);
    setText('');
    setRows(null);
    setError(null);
    setBusy(false);
    setTranscribing(false);
    setMicError(null);
  }

  async function startRecording() {
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
      const mimeType = preferred.find((t) => MediaRecorder.isTypeSupported?.(t));
      const rec = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 32000, // speech-grade, keeps the upload tiny
      });
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = handleStop;
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
      // Safety cap: an upload has to stay under the serverless body limit.
      window.setTimeout(() => {
        if (rec.state === 'recording') rec.stop();
      }, 90_000);
    } catch {
      releaseMic();
      setMicError('Microphone blocked. Allow mic access, or type your notes.');
    }
  }

  function stopRecording() {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  }

  async function handleStop() {
    setRecording(false);
    releaseMic();

    const type = recorderRef.current?.mimeType || 'audio/webm';
    const blob = new Blob(chunksRef.current, { type });
    chunksRef.current = [];
    if (blob.size === 0) return;

    const ext = type.includes('mp4') ? 'mp4' : type.includes('ogg') ? 'ogg' : 'webm';
    const fd = new FormData();
    fd.append('audio', blob, `recording.${ext}`);

    setTranscribing(true);
    try {
      const res = await fetch('/api/ai/transcribe', { method: 'POST', body: fd });
      const data = (await res.json().catch(() => ({}))) as {
        text?: string;
        error?: string;
      };
      if (!res.ok) {
        setMicError(data.error ?? 'Transcription failed.');
        return;
      }
      const t = (data.text ?? '').trim();
      if (!t) {
        setMicError('Nothing was picked up. Try again or type the notes.');
        return;
      }
      // Append, never replace: the AD can dictate scene by scene and keep editing.
      setText((prev) => (prev ? `${prev.trimEnd()}\n${t}` : t));
    } catch {
      setMicError('Transcription failed. Try again or type the notes.');
    } finally {
      setTranscribing(false);
    }
  }

  // Release the mic if the panel unmounts mid-recording.
  useEffect(() => releaseMic, []);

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
      {micSupported && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={recording ? stopRecording : startRecording}
            disabled={transcribing}
            aria-label={recording ? 'Stop recording' : 'Record scene notes'}
            className={`min-h-[44px] rounded-lg border px-3 font-semibold active:scale-[0.98] disabled:opacity-50 ${
              recording
                ? 'border-danger text-danger'
                : 'border-border text-muted'
            }`}
          >
            {transcribing
              ? 'Transcribing…'
              : recording
                ? '\u25CF Recording — tap to stop'
                : '\u{1F3A4} Record notes'}
          </button>
          <span aria-live="polite" className="text-xs text-muted">
            {recording ? 'Stops on its own after 90 seconds.' : ''}
          </span>
        </div>
      )}

      {micError && (
        <p role="alert" className="mt-2 text-sm font-medium text-danger">
          {micError}
        </p>
      )}

      <p className="mt-2 text-xs text-muted">
        Text and audio you record are sent to the AI provider for processing.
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
