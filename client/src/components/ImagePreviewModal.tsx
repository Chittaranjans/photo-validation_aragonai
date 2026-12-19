import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ImageOff,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import {
  cx,
  describeMetrics,
  formatBytes,
  formatDimensions,
  isHeicMime,
  isRenderableMime,
} from '../lib/format';
import type { UploadedImage } from '../types';

interface ImagePreviewModalProps {
  image: UploadedImage;
  deleting: boolean;
  onClose: () => void;
  onDelete: () => void;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function mimeLabel(mimeType: string): string {
  if (mimeType === 'image/jpeg') return 'JPG';
  if (mimeType === 'image/png') return 'PNG';
  if (isHeicMime(mimeType)) return 'HEIC';
  return 'Unknown';
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <dt className="shrink-0 text-slate-400">{label}</dt>
      <dd className={cx('min-w-0 break-words text-right font-medium text-slate-800', mono && 'font-mono text-[11px]')}>
        {value}
      </dd>
    </div>
  );
}

export function ImagePreviewModal({ image, deleting, onClose, onDelete }: ImagePreviewModalProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const isProcessing = image.status === 'PENDING' || image.status === 'PROCESSING';
  const canRender = isRenderableMime(image.mimeType);
  const dimensions = formatDimensions(image);
  const metrics = describeMetrics(image);

  const statusBlock =
    image.status === 'ACCEPTED' ? (
      <p className="flex items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50 px-3 py-2 text-[13px] font-medium text-emerald-800">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
        <span>Accepted — ready for avatar training.</span>
      </p>
    ) : image.status === 'REJECTED' ? (
      <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2">
        <p className="flex items-start gap-2 text-[13px] font-medium text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
          <span>{image.rejectionReason ?? 'This photo could not be validated.'}</span>
        </p>
        {image.rejectionCode && (
          <p className="mt-1.5 inline-block rounded-md bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-tight text-rose-700">
            {image.rejectionCode}
          </p>
        )}
      </div>
    ) : (
      <p className="flex items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-2 text-[13px] font-medium text-amber-800">
        {isProcessing ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
        ) : (
          <Clock className="h-4 w-4 shrink-0" />
        )}
        <span>{image.status === 'PENDING' ? 'Queued for validation…' : 'Checking sharpness, faces & duplicates…'}</span>
      </p>
    );

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Photo details: ${image.originalName}`}
    >
      <button
        type="button"
        aria-label="Close preview"
        onClick={onClose}
        tabIndex={-1}
        className="absolute inset-0 cursor-default animate-fade-in bg-slate-950/60 backdrop-blur-sm"
      />

      <div className="relative z-10 flex max-h-[92vh] w-full max-w-4xl animate-pop flex-col overflow-hidden rounded-2xl bg-white shadow-2xl md:flex-row">
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          aria-label="Close preview"
          className="absolute right-3 top-3 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-slate-600 shadow-md ring-1 ring-black/5 transition hover:bg-white hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex min-h-0 shrink-0 items-center justify-center bg-slate-950 md:flex-1">
          {canRender ? (
            <img
              src={image.url}
              alt={image.originalName}
              className="max-h-[46vh] w-auto max-w-full object-contain md:max-h-[86vh]"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 px-6 py-16 text-slate-400">
              <ImageOff className="h-10 w-10" />
              <p className="text-sm">No preview available for this file.</p>
            </div>
          )}
        </div>

        <aside className="flex w-full flex-col overflow-y-auto md:w-[320px] md:shrink-0">
          <div className="space-y-3 border-b border-slate-100 p-4 pr-12">
            <p className="break-words text-sm font-bold text-slate-900">{image.originalName}</p>
            {statusBlock}
          </div>

          <dl className="divide-y divide-slate-100 px-4 py-2 text-xs">
            <Row label="Format" value={`${mimeLabel(image.mimeType)} · ${formatBytes(image.fileSize)}`} />
            {dimensions && <Row label="Dimensions" value={`${dimensions} px`} />}
            {image.rejectionCode && <Row label="Reason code" value={image.rejectionCode} mono />}
            {typeof image.metadata?.blurScore === 'number' && (
              <Row label="Sharpness score" value={image.metadata.blurScore.toFixed(2)} />
            )}
            {typeof image.metadata?.faceCount === 'number' && (
              <Row label="Faces detected" value={String(image.metadata.faceCount)} />
            )}
            {typeof image.metadata?.faceAreaRatio === 'number' && (
              <Row
                label="Face area"
                value={`${(image.metadata.faceAreaRatio * 100).toFixed(2)}% of frame`}
              />
            )}
            {typeof image.metadata?.hammingDistance === 'number' && (
              <Row label="Closest duplicate Δ" value={String(image.metadata.hammingDistance)} />
            )}
            {image.perceptualHash && <Row label="Perceptual hash" value={image.perceptualHash} mono />}
            <Row label="Uploaded" value={formatDateTime(image.createdAt)} />
          </dl>

          {metrics.length > 0 && (
            <div className="px-4 pb-1 text-[11px] leading-relaxed text-slate-400">
              {metrics.map((metric) => (
                <p key={metric.short}>{metric.long}</p>
              ))}
            </div>
          )}

          <div className="mt-auto border-t border-slate-100 p-4">
            {confirmingDelete ? (
              <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-3">
                <p className="text-xs font-semibold text-rose-900">Remove this photo from the upload?</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Keep
                  </button>
                  <button
                    type="button"
                    onClick={onDelete}
                    disabled={deleting}
                    className="flex-1 rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-600 disabled:opacity-60"
                  >
                    {deleting ? 'Removing…' : 'Remove'}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                disabled={deleting}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-600 transition hover:border-rose-300 hover:bg-rose-50 disabled:opacity-60"
              >
                {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                {deleting ? 'Removing…' : 'Delete photo'}
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>,
    document.body,
  );
}
