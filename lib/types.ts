export type SceneStatus = 'scheduled' | 'shot' | 'cut';

export interface Scene {
  id: string;
  number: string;        // e.g. "12A"
  description: string;
  time: string;          // scheduled "HH:MM" (24h)
  status: SceneStatus;
  remarks?: string;
  okTakes?: number;
}

export interface CastMember {
  id: string;
  name: string;
  character: string;
  callTime: string;      // "HH:MM" (24h)
}

export interface DailyReportRow {
  id: string;
  sceneNumber: string;
  description: string;
  artists: string;       // comma-separated names
  shotNumber: string;
  okTakes?: number;
  remarks?: string;
}

export interface DailyReport {
  rows: DailyReportRow[];
  hardDiskNumber: string;   // media/drive number for editors
  generalRemarks?: string;
}

export interface ShootDay {
  title: string;         // e.g. "Day 4 — Rooftop"
  date: string;          // ISO "YYYY-MM-DD"
  location: string;
  locationMapUrl?: string;
  generalCallTime: string; // "HH:MM"
  notes?: string;
}

export interface CallSheet {
  id: string;
  version: number;
  shoot: ShootDay;
  scenes: Scene[];
  cast: CastMember[];
  dailyReport?: DailyReport;
  createdAt: number;
  updatedAt: number;
}

/**
 * The shape accepted by POST /api/sheets — a CallSheet without the
 * server-managed fields. The server generates id/version/timestamps.
 */
export type CallSheetInput = Omit<
  CallSheet,
  'id' | 'version' | 'createdAt' | 'updatedAt'
>;

/** Lightweight metadata persisted in localStorage for the "My call sheets" list. */
export interface LocalSheetMeta {
  id: string;
  title: string;
  updatedAt: number;
}
