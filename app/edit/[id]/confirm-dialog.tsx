'use client';

import { useEffect, useId, useRef } from 'react';

/**
 * A modal confirmation, for actions that can't be taken back.
 *
 * Deliberately not `window.confirm`: that blocks the whole tab, can't carry an
 * in-flight state or an error, and ignores the app's type and colour. This
 * keeps the page's own design and handles the things a real dialog owes the
 * user — focus moves in and is trapped while it is open, Escape and the
 * backdrop cancel, and focus returns to whatever opened it.
 *
 * Cancel takes the focus on open, not Confirm, so a stray Enter can't destroy
 * anything.
 */
export default function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  busyLabel,
  cancelLabel = 'Cancel',
  busy = false,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  /** Shown on the confirm button while `busy`. Defaults to `confirmLabel`. */
  busyLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const bodyId = useId();

  // The newest onCancel, so the key handler never closes over a stale one and
  // never has to re-subscribe when the parent re-renders.
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  });

  // Move focus in on open, and hand it back to the trigger on close.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    return () => previous?.focus?.();
  }, [open]);

  // While the action runs both buttons are disabled, which would otherwise
  // drop focus onto <body> and out of the dialog. Park it on the panel.
  useEffect(() => {
    if (open && busy) panelRef.current?.focus();
  }, [open, busy]);

  // Escape cancels; Tab cycles inside the dialog.
  useEffect(() => {
    if (!open) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (busy) return; // don't walk away from an action in flight
        e.preventDefault();
        onCancelRef.current();
        return;
      }
      if (e.key !== 'Tab') return;

      const panel = panelRef.current;
      if (!panel) return;
      const focusable = panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) {
        // Nothing to move to (everything is disabled) — stay put.
        e.preventDefault();
        panel.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, busy]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/40 p-4 sm:items-center"
      // mousedown, not click: a drag that starts inside the panel and ends on
      // the backdrop must not count as dismissing it.
      onMouseDown={(e) => {
        if (busy) return;
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-lg outline-none"
      >
        <h2 id={titleId} className="text-lg font-bold">
          {title}
        </h2>
        <div id={bodyId} className="mt-2 text-muted">
          {body}
        </div>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm font-medium text-danger"
          >
            {error}
          </p>
        )}

        <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[44px] rounded-xl border border-border px-5 font-semibold text-foreground active:scale-[0.99] disabled:opacity-60"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="min-h-[44px] rounded-xl bg-danger px-5 font-semibold text-white active:scale-[0.99] disabled:opacity-60"
          >
            {busy ? (busyLabel ?? confirmLabel) : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
