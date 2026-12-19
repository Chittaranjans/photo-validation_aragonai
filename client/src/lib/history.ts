import { HISTORY_STORAGE_KEY, MAX_HISTORY_ENTRIES } from './constants';
import { isRenderableMime } from './format';
import type { UploadStatusResponse } from '../types';

export interface HistoryEntry {
  id: string;
  createdAt: string;
  total: number;
  accepted: number;
  rejected: number;
  inProgress: number;
  previewUrl: string | null;
  previewName: string | null;
}

export function toHistoryEntry(result: UploadStatusResponse): HistoryEntry {
  const { upload, counts, groups } = result;
  const images = [...groups.accepted, ...groups.rejected, ...groups.processing];
  const firstImage = images[0] ?? null;
  const previewImage = images.find((image) => isRenderableMime(image.mimeType)) ?? null;
  return {
    id: upload.id,
    createdAt: upload.createdAt,
    total: counts.total,
    accepted: counts.accepted,
    rejected: counts.rejected,
    inProgress: counts.pending + counts.processing,
    previewUrl: previewImage?.url ?? null,
    previewName: firstImage?.originalName ?? null,
  };
}

export function historyEntriesEqual(a: HistoryEntry, b: HistoryEntry): boolean {
  return (
    a.id === b.id &&
    a.createdAt === b.createdAt &&
    a.total === b.total &&
    a.accepted === b.accepted &&
    a.rejected === b.rejected &&
    a.inProgress === b.inProgress &&
    a.previewUrl === b.previewUrl &&
    a.previewName === b.previewName
  );
}

function readCount(source: Record<string, unknown>, key: string): number | null {
  const value = source[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
}

function normalizeEntry(value: unknown): HistoryEntry | null {
  if (typeof value !== 'object' || value === null) return null;
  const source = value as Record<string, unknown>;
  if (typeof source.id !== 'string' || source.id.length === 0) return null;
  if (typeof source.createdAt !== 'string' || Number.isNaN(Date.parse(source.createdAt))) return null;

  const total = readCount(source, 'total');
  const accepted = readCount(source, 'accepted');
  const rejected = readCount(source, 'rejected');
  const inProgress = readCount(source, 'inProgress');
  if (total === null || accepted === null || rejected === null || inProgress === null) return null;

  return {
    id: source.id,
    createdAt: source.createdAt,
    total,
    accepted,
    rejected,
    inProgress,
    previewUrl:
      typeof source.previewUrl === 'string' && source.previewUrl.length > 0 ? source.previewUrl : null,
    previewName:
      typeof source.previewName === 'string' && source.previewName.length > 0 ? source.previewName : null,
  };
}

export function sortHistory(entries: HistoryEntry[]): HistoryEntry[] {
  return [...entries].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function parseHistory(raw: string | null): HistoryEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const entries: HistoryEntry[] = [];
    for (const item of parsed) {
      const entry = normalizeEntry(item);
      if (!entry || seen.has(entry.id)) continue;
      seen.add(entry.id);
      entries.push(entry);
    }
    return sortHistory(entries).slice(0, MAX_HISTORY_ENTRIES);
  } catch {
    return [];
  }
}

export function loadHistory(): HistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    return parseHistory(window.localStorage.getItem(HISTORY_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function saveHistory(entries: HistoryEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = JSON.stringify(entries);
    if (window.localStorage.getItem(HISTORY_STORAGE_KEY) !== raw) {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, raw);
    }
  } catch {
    // Storage may be unavailable (private mode, quota); history still works in memory.
  }
}
