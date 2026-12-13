import type { CallSheetInput } from './types';

/** Today's date as an ISO "YYYY-MM-DD" string, in the viewer's local time. */
export function todayISO(): string {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

/** The body POSTed to /api/sheets when the AD starts a new call sheet. */
export function blankSheetInput(): CallSheetInput {
  return {
    shoot: {
      title: 'Untitled call sheet',
      date: todayISO(),
      location: '',
      locationMapUrl: '',
      generalCallTime: '08:00',
      notes: '',
    },
    scenes: [],
    cast: [],
  };
}
