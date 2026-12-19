import type { ComponentType } from 'react';
import { CheckCircle2, Clock, Info, Loader2, RotateCcw, XCircle } from 'lucide-react';
import { cx, pluralize } from '../lib/format';
import type { UploadStatusResponse } from '../types';

interface SummaryCardProps {
  result: UploadStatusResponse;
  isComplete: boolean;
  onReset: () => void;
}

type TileTone = 'emerald' | 'rose' | 'amber';

const TILE_STYLES: Record<TileTone, string> = {
  emerald: 'border-emerald-200/70 bg-emerald-50/70 text-emerald-700',
  rose: 'border-rose-200/70 bg-rose-50/70 text-rose-700',
  amber: 'border-amber-200/70 bg-amber-50/70 text-amber-700',
};

function CountTile({
  tone,
  icon: Icon,
  label,
  value,
  spinning = false,
}: {
  tone: TileTone;
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: number;
  spinning?: boolean;
}) {
  return (
    <div className={cx('rounded-xl border px-3 py-2.5', TILE_STYLES[tone])}>
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide opacity-80">
        <Icon className={cx('h-3.5 w-3.5 shrink-0', spinning && 'animate-spin')} />
        <span className="truncate">{label}</span>
      </div>
      <p className="mt-1 text-2xl font-extrabold leading-none tabular-nums">{value}</p>
    </div>
  );
}

export function SummaryCard({ result, isComplete, onReset }: SummaryCardProps) {
  const { counts } = result;
  const done = counts.accepted + counts.rejected;
  const inProgress = counts.pending + counts.processing;
  const total = counts.total;
  const base = Math.max(total, 1);
  const acceptedPercent = (counts.accepted / base) * 100;
  const rejectedPercent = (counts.rejected / base) * 100;
  const processingPercent = (inProgress / base) * 100;

  const heading =
    total === 0 ? 'Upload is empty' : isComplete ? 'Validation complete' : 'Validating your photos…';
  const subheading =
    total === 0
      ? 'Every photo in this upload has been removed.'
      : isComplete
        ? `${pluralize(total, 'photo')} checked — ${counts.accepted} accepted${counts.rejected > 0 ? `, ${counts.rejected} rejected` : ''}.`
        : `${done} of ${pluralize(total, 'photo')} checked — results appear as each photo finishes.`;

  return (
    <section aria-label="Validation summary" className="animate-slide-up rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span
            className={cx(
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl',
              isComplete ? 'bg-emerald-50 text-emerald-600' : 'bg-indigo-50 text-indigo-600',
            )}
          >
            {isComplete ? (
              <CheckCircle2 className="h-6 w-6" />
            ) : (
              <Loader2 className="h-6 w-6 animate-spin" />
            )}
          </span>
          <div>
            <h2 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">{heading}</h2>
            <p className="mt-0.5 text-sm text-slate-500">{subheading}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          New upload
        </button>
      </div>

      <div className="mt-5 grid grid-cols-3 gap-2 sm:max-w-md">
        <CountTile tone="emerald" icon={CheckCircle2} label="Accepted" value={counts.accepted} />
        <CountTile tone="rose" icon={XCircle} label="Rejected" value={counts.rejected} />
        <CountTile
          tone="amber"
          icon={inProgress > 0 ? Loader2 : Clock}
          label="In progress"
          value={inProgress}
          spinning={inProgress > 0}
        />
      </div>

      <div className="mt-5">
        <div
          className="flex h-2.5 w-full gap-px overflow-hidden rounded-full bg-slate-100"
          role="progressbar"
          aria-label="Validation progress"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          aria-valuetext={`${done} of ${total} photos checked`}
        >
          {counts.accepted > 0 && (
            <div
              className="h-full bg-emerald-500 transition-[width] duration-500 ease-out"
              style={{ width: `${acceptedPercent}%` }}
            />
          )}
          {counts.rejected > 0 && (
            <div
              className="h-full bg-rose-400 transition-[width] duration-500 ease-out"
              style={{ width: `${rejectedPercent}%` }}
            />
          )}
          {inProgress > 0 && (
            <div
              className="h-full animate-pulse bg-amber-400 transition-[width] duration-500 ease-out"
              style={{ width: `${processingPercent}%` }}
            />
          )}
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            {isComplete ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
            ) : (
              <Info className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
            )}
            {total === 0
              ? 'Start a new upload to validate more photos.'
              : isComplete
                ? 'All photos processed.'
                : 'Safe to refresh — validation keeps running on the server.'}
          </span>
          <span className="shrink-0 font-semibold tabular-nums text-slate-600">
            {done}/{total} checked
          </span>
        </div>
      </div>
    </section>
  );
}
