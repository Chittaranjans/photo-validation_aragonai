import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ImageOff,
  Loader2,
  Maximize2,
  Trash2,
  X,
  Image as ImageIcon,
} from 'lucide-react';
import { cx, describeMetrics, formatBytes, formatDimensions, isHeicMime, isRenderableMime } from '../lib/format';
import type { UploadedImage } from '../types';

interface ImageCardProps {
  image: UploadedImage;
  onOpen: (imageId: string) => void;
  onDelete: (imageId: string) => void;
  deleting: boolean;
}

function mimeLabel(mimeType: string): string {
  if (mimeType === 'image/jpeg') return 'JPG';
  if (mimeType === 'image/png') return 'PNG';
  if (isHeicMime(mimeType)) return 'HEIC';
  return 'File';
}

export function ImageCard({ image, onOpen, onDelete, deleting }: ImageCardProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);

  useEffect(() => {
    setPreviewFailed(false);
  }, [image.url]);

  const isProcessing = image.status === 'PENDING' || image.status === 'PROCESSING';
  const heicConverting = isHeicMime(image.mimeType) && isProcessing;
  const hasPreview = isRenderableMime(image.mimeType) && !previewFailed;
  const metrics = describeMetrics(image);
  const dimensions = formatDimensions(image);

  const preview = hasPreview ? (
    <img
      src={image.url}
      alt={image.originalName}
      loading="lazy"
      onError={() => setPreviewFailed(true)}
      className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
    />
  ) : heicConverting ? (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-amber-50 to-slate-100 px-2 text-center text-amber-700">
      <ImageIcon className="h-6 w-6 opacity-70" />
      <span className="text-[11px] font-semibold">Converting HEIC…</span>
    </div>
  ) : (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-slate-100 px-2 text-center text-slate-400">
      <ImageOff className="h-6 w-6" />
      <span className="text-[11px] font-medium">{isProcessing ? 'Preparing preview…' : 'No preview available'}</span>
    </div>
  );

  const statusBadge =
    image.status === 'ACCEPTED' ? (
      <span className="absolute left-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white shadow-md ring-2 ring-white/80">
        <Check className="h-3.5 w-3.5" strokeWidth={3} />
      </span>
    ) : image.status === 'REJECTED' ? (
      <span className="absolute left-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-rose-500 text-white shadow-md ring-2 ring-white/80">
        <X className="h-3.5 w-3.5" strokeWidth={3} />
      </span>
    ) : (
      <span className="absolute left-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-white shadow-md ring-2 ring-white/80">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      </span>
    );

  const statusLine =
    image.status === 'ACCEPTED' ? (
      <p className="flex items-center gap-1.5 rounded-lg border border-emerald-200/70 bg-emerald-50 px-2 py-1.5 text-[11.5px] font-medium leading-snug text-emerald-800">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
        <span>Accepted{dimensions ? ` · ${dimensions} px` : ''} · ready for training</span>
      </p>
    ) : image.status === 'REJECTED' ? (
      <p className="flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs font-medium leading-snug text-rose-800">
        <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0 text-rose-500" />
        <span>{image.rejectionReason ?? 'This photo could not be validated.'}</span>
      </p>
    ) : (
      <p className="flex items-center gap-1.5 rounded-lg border border-amber-200/80 bg-amber-50 px-2 py-1.5 text-[11.5px] font-medium leading-snug text-amber-800">
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
        <span>{image.status === 'PENDING' ? 'Queued for validation…' : 'Checking sharpness, faces & duplicates…'}</span>
      </p>
    );

  return (
    <article
      className={cx(
        'group relative flex animate-fade-in flex-col overflow-hidden rounded-xl border bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md',
        image.status === 'REJECTED'
          ? 'border-rose-200/80'
          : image.status === 'ACCEPTED'
            ? 'border-slate-200 hover:border-emerald-200'
            : 'border-amber-200/80',
        deleting && 'pointer-events-none opacity-50',
      )}
    >
      {confirmingDelete && (
        <div
          role="dialog"
          aria-label={`Confirm removing ${image.originalName}`}
          className="absolute inset-0 z-20 flex animate-fade-in flex-col items-center justify-center gap-2 bg-slate-900/75 p-2 text-center backdrop-blur-[2px]"
        >
          <p className="text-xs font-semibold leading-snug text-white">Remove this photo?</p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="rounded-lg bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-white"
            >
              Keep
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmingDelete(false);
                onDelete(image.id);
              }}
              className="rounded-lg bg-rose-500 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-600"
            >
              Remove
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          if (hasPreview) onOpen(image.id);
        }}
        disabled={!hasPreview}
        aria-label={hasPreview ? `Preview ${image.originalName}` : undefined}
        className={cx(
          'relative block aspect-square w-full overflow-hidden bg-slate-100 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500',
          hasPreview && 'cursor-zoom-in',
        )}
      >
        {preview}
        {statusBadge}
        {hasPreview && (
          <span className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center pb-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/70 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur">
              <Maximize2 className="h-3 w-3" />
              Preview
            </span>
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={() => setConfirmingDelete(true)}
        disabled={deleting}
        aria-label={`Delete ${image.originalName}`}
        title="Delete photo"
        className="absolute right-1.5 top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-slate-500 shadow-sm ring-1 ring-black/5 backdrop-blur transition hover:bg-white hover:text-rose-600 disabled:opacity-60"
      >
        {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
      </button>

      <div className="flex flex-1 flex-col gap-2 p-2.5">
        <div className="flex items-center justify-between gap-1.5">
          <p className="min-w-0 truncate text-[13px] font-semibold text-slate-800" title={image.originalName}>
            {image.originalName}
          </p>
          {image.status === 'REJECTED' && image.rejectionCode && (
            <span
              className="shrink-0 rounded-md bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-tight text-rose-700"
              title={image.rejectionCode}
            >
              {image.rejectionCode}
            </span>
          )}
          {isProcessing && (
            <span className="shrink-0 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
              {image.status === 'PENDING' ? 'Queued' : 'Checking'}
            </span>
          )}
        </div>

        {statusLine}

        {metrics.length > 0 && (
          <p
            className="truncate font-mono text-[10.5px] leading-4 text-slate-400"
            title={metrics.map((metric) => metric.long).join('\n')}
          >
            {metrics.map((metric) => metric.short).join(' · ')}
          </p>
        )}

        <p className="mt-auto text-[10.5px] text-slate-400">
          {mimeLabel(image.mimeType)} · {formatBytes(image.fileSize)}
        </p>
      </div>
    </article>
  );
}
