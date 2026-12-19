import type { ComponentType, ReactNode } from 'react';
import { cx } from '../lib/format';

type SectionTone = 'amber' | 'emerald' | 'rose';

interface ImageSectionProps {
  title: string;
  description: string;
  count: number;
  tone: SectionTone;
  icon: ComponentType<{ className?: string }>;
  spinning?: boolean;
  emptyMessage: string;
  children?: ReactNode;
}

const TONES: Record<
  SectionTone,
  { iconWrap: string; badge: string; empty: string }
> = {
  amber: {
    iconWrap: 'bg-amber-100 text-amber-600',
    badge: 'bg-amber-100 text-amber-800',
    empty: 'border-amber-200/80 bg-amber-50/50 text-amber-800/80',
  },
  emerald: {
    iconWrap: 'bg-emerald-100 text-emerald-600',
    badge: 'bg-emerald-100 text-emerald-800',
    empty: 'border-emerald-200/80 bg-emerald-50/50 text-emerald-800/80',
  },
  rose: {
    iconWrap: 'bg-rose-100 text-rose-600',
    badge: 'bg-rose-100 text-rose-800',
    empty: 'border-rose-200/80 bg-rose-50/50 text-rose-800/80',
  },
};

export function ImageSection({
  title,
  description,
  count,
  tone,
  icon: Icon,
  spinning = false,
  emptyMessage,
  children,
}: ImageSectionProps) {
  const palette = TONES[tone];

  return (
    <section aria-label={title}>
      <div className="mb-3 flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', palette.iconWrap)}>
          <Icon className={cx('h-4 w-4', spinning && 'animate-spin')} />
        </span>
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800">{title}</h2>
        <span className={cx('rounded-full px-2 py-0.5 text-xs font-bold tabular-nums', palette.badge)}>{count}</span>
        <p className="min-w-0 flex-1 truncate text-[13px] text-slate-400">{description}</p>
      </div>

      {count > 0 ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">{children}</div>
      ) : (
        <div
          className={cx(
            'flex items-center gap-2 rounded-xl border border-dashed px-4 py-3.5 text-[13px] font-medium',
            palette.empty,
          )}
        >
          <Icon className={cx('h-4 w-4 shrink-0 opacity-80', spinning && 'animate-spin')} />
          <span>{emptyMessage}</span>
        </div>
      )}
    </section>
  );
}
