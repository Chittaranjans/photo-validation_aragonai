import { useEffect, useState } from 'react';
import { CheckCircle2, History, ImageOff, Loader2, Trash2, X, XCircle } from 'lucide-react';
import type { UploadHistoryController } from '../hooks/useUploadHistory';
import { formatDateTime, pluralize } from '../lib/format';
import type { HistoryEntry } from '../lib/history';

interface UploadHistoryProps {
  history: UploadHistoryController;
  onOpen: (uploadId: string) => void;
}

function entryTitle(entry: HistoryEntry): string {
  if (entry.total === 0) return 'All photos removed';
  if (!entry.previewName) return pluralize(entry.total, 'photo');
  return entry.total > 1 ? `${entry.previewName} + ${entry.total - 1} more` : entry.previewName;
}

function entryAriaLabel(entry: HistoryEntry): string {
  const date = formatDateTime(entry.createdAt);
  if (entry.total === 0) return `Open upload from ${date}: all photos removed`;
  const parts = [`${entry.accepted} accepted`, `${entry.rejected} rejected`];
  if (entry.inProgress > 0) parts.push(`${entry.inProgress} still checking`);
  return `Open upload from ${date}: ${entryTitle(entry)} (${parts.join(', ')})`;
}

function HistoryThumbnail({ entry }: { entry: HistoryEntry }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [entry.previewUrl]);

  if (!entry.previewUrl || failed) {
    return (
      <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-400">
        <ImageOff className="h-4 w-4" />
      </span>
    );
  }
  return (
    <img
      src={entry.previewUrl}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover"
    />
  );
}

function HistoryCounts({ entry }: { entry: HistoryEntry }) {
  if (entry.total === 0) {
    return (
      <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-500">
        No photos left
      </span>
    );
  }
  return (
    <>
      {entry.accepted > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/70 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
          <CheckCircle2 className="h-3 w-3 shrink-0" />
          {entry.accepted} accepted
        </span>
      )}
      {entry.rejected > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-200/70 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
          <XCircle className="h-3 w-3 shrink-0" />
          {entry.rejected} rejected
        </span>
      )}
      {entry.inProgress > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200/70 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
          <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
          {entry.inProgress} checking
        </span>
      )}
    </>
  );
}

export function UploadHistory({ history, onOpen }: UploadHistoryProps) {
  const { entries } = history;
  const [confirmingClear, setConfirmingClear] = useState(false);

  useEffect(() => {
    if (entries.length === 0) setConfirmingClear(false);
  }, [entries.length]);

  return (
    <section aria-label="Upload history" className="animate-slide-up">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <History className="h-4 w-4" />
            </span>
            Upload history
            {entries.length > 0 && (
              <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-600">
                {entries.length}
              </span>
            )}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Saved in this browser — open any past upload to revisit its results.
          </p>
        </div>

        {confirmingClear ? (
          <div
            role="alertdialog"
            aria-label="Confirm clearing upload history"
            className="flex animate-fade-in flex-wrap items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5"
          >
            <span className="text-xs font-semibold text-rose-800">Clear all history?</span>
            <button
              type="button"
              onClick={() => setConfirmingClear(false)}
              className="rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                history.clear();
                setConfirmingClear(false);
              }}
              className="rounded-lg bg-rose-500 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 focus-visible:ring-offset-2"
            >
              Clear all
            </button>
          </div>
        ) : (
          entries.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmingClear(true)}
              title="Removes saved entries from this browser only — uploads on the server are not deleted."
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear all history
            </button>
          )
        )}
      </div>

      {entries.length === 0 ? (
        <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-dashed border-slate-200 bg-white/70 px-4 py-7 text-center">
          <History className="h-5 w-5 text-slate-300" />
          <p className="text-sm font-medium text-slate-500">No uploads yet</p>
          <p className="max-w-md text-xs text-slate-400">
            Validate a batch of photos and it will appear here so you can come back to its results anytime.
          </p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((entry) => (
            <li key={entry.id} className="group relative animate-fade-in">
              <button
                type="button"
                onClick={() => onOpen(entry.id)}
                aria-label={entryAriaLabel(entry)}
                className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 pr-10 text-left shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  <HistoryThumbnail entry={entry} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                    <span className="min-w-0 truncate text-[13px] font-semibold text-slate-800">
                      {entryTitle(entry)}
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums text-slate-400">
                      {formatDateTime(entry.createdAt)}
                    </span>
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1">
                    <HistoryCounts entry={entry} />
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => history.remove(entry.id)}
                aria-label={`Remove upload from history: ${entryTitle(entry)}`}
                title="Remove from history"
                className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
