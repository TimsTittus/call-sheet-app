/**
 * Minimal RFC 4180 CSV helpers for the Daily Production Report export.
 * No dependencies: the CSV is built and downloaded entirely in the browser.
 */

export type CsvCell = string | number | undefined | null;

/** A cell needs quoting if it contains a comma, a quote, or a line break. */
const NEEDS_QUOTES = /[",\r\n]/;

/** Escape one cell: wrap in quotes when needed, doubling inner quotes. */
export function csvCell(value: CsvCell): string {
  if (value === undefined || value === null) return '';
  const s = String(value);
  if (!NEEDS_QUOTES.test(s)) return s;
  return `"${s.replace(/"/g, '""')}"`;
}

/**
 * Join a grid of cells into a CSV document. Rows are CRLF-separated, which is
 * what Excel expects; Google Sheets accepts it too. An empty inner array
 * becomes a blank spacer line.
 */
export function toCsv(rows: CsvCell[][]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

/**
 * Hand the browser a CSV file to save, via a Blob + a temporary anchor.
 * The leading BOM makes Excel read the file as UTF-8 (accents, ₹, em dashes)
 * instead of guessing a legacy codepage.
 */
export function downloadCsv(filename: string, csv: string): void {
  if (typeof window === 'undefined') return;

  const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Let the download start before the blob URL is released.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** "Day 4 — Rooftop" → "day-4-rooftop", for a safe download filename. */
export function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return slug || 'report';
}
