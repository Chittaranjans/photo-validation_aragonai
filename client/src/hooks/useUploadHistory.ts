import { useCallback, useEffect, useMemo, useState } from 'react';
import { HISTORY_STORAGE_KEY, MAX_HISTORY_ENTRIES } from '../lib/constants';
import {
  historyEntriesEqual,
  loadHistory,
  parseHistory,
  saveHistory,
  sortHistory,
  type HistoryEntry,
} from '../lib/history';

export interface UploadHistoryController {
  entries: HistoryEntry[];
  upsert: (entry: HistoryEntry) => void;
  remove: (id: string) => void;
  clear: () => void;
}

export function useUploadHistory(): UploadHistoryController {
  const [entries, setEntries] = useState<HistoryEntry[]>(loadHistory);

  useEffect(() => {
    saveHistory(entries);
  }, [entries]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== HISTORY_STORAGE_KEY) return;
      setEntries(parseHistory(event.key === HISTORY_STORAGE_KEY ? event.newValue : null));
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const upsert = useCallback((entry: HistoryEntry) => {
    setEntries((previous) => {
      const existing = previous.find((item) => item.id === entry.id);
      if (existing && historyEntriesEqual(existing, entry)) return previous;
      const next = sortHistory([entry, ...previous.filter((item) => item.id !== entry.id)]).slice(
        0,
        MAX_HISTORY_ENTRIES,
      );
      return next;
    });
  }, []);

  const remove = useCallback((id: string) => {
    setEntries((previous) =>
      previous.some((item) => item.id === id) ? previous.filter((item) => item.id !== id) : previous,
    );
  }, []);

  const clear = useCallback(() => {
    setEntries((previous) => (previous.length === 0 ? previous : []));
  }, []);

  return useMemo(() => ({ entries, upsert, remove, clear }), [entries, upsert, remove, clear]);
}
