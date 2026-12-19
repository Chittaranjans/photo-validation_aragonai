import { useCallback, useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent } from 'react';
import { AlertTriangle, CloudUpload, Image as ImageIcon, Loader2, Upload, X } from 'lucide-react';
import type { ImageUploadController } from '../hooks/useImageUpload';
import {
  ACCEPTED_EXTENSIONS_LABEL,
  ACCEPT_ATTRIBUTE,
  MAX_FILES_PER_UPLOAD,
  MAX_FILE_SIZE_MB,
} from '../lib/constants';
import { cx, pluralize } from '../lib/format';

interface UploadPanelProps {
  upload: ImageUploadController;
}

export function UploadPanel({ upload }: UploadPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const isUploading = upload.phase === 'uploading';

  const openPicker = useCallback(() => {
    if (!isUploading) inputRef.current?.click();
  }, [isUploading]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { files } = event.target;
    if (files && files.length > 0) void upload.addFiles(files);
    event.target.value = '';
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (isUploading) return;
    dragDepth.current += 1;
    setDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = isUploading ? 'none' : 'copy';
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (isUploading) return;
    const { files } = event.dataTransfer;
    if (files && files.length > 0) void upload.addFiles(files);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openPicker();
    }
  };

  const progress = upload.uploadProgress ?? 0;

  return (
    <section aria-label="Upload photos" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT_ATTRIBUTE}
        onChange={handleChange}
        className="sr-only"
        tabIndex={-1}
      />

      <div
        role="button"
        tabIndex={isUploading ? -1 : 0}
        aria-disabled={isUploading}
        aria-label={`Add photos: drag and drop, or press Enter to browse. Up to ${MAX_FILES_PER_UPLOAD} photos, ${MAX_FILE_SIZE_MB} MB each.`}
        onClick={openPicker}
        onKeyDown={handleKeyDown}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cx(
          'relative flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-5 py-9 text-center outline-none transition-all duration-200 sm:py-12',
          dragging
            ? 'border-indigo-500 bg-indigo-50/80 ring-4 ring-indigo-100'
            : 'border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/40 focus-visible:border-indigo-500 focus-visible:ring-4 focus-visible:ring-indigo-100',
          isUploading && 'pointer-events-none opacity-60',
        )}
      >
        <span
          className={cx(
            'flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-lg transition-all duration-200',
            dragging
              ? 'scale-110 bg-indigo-500 shadow-indigo-500/30'
              : 'bg-gradient-to-br from-indigo-500 to-violet-600 shadow-indigo-500/25',
          )}
        >
          {dragging ? <Upload className="h-6 w-6" /> : <CloudUpload className="h-6 w-6" />}
        </span>
        <div>
          <p className="text-base font-semibold text-slate-900 sm:text-lg">
            {dragging ? 'Drop your photos to add them' : 'Drag & drop your photos here'}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            or{' '}
            <span className="font-semibold text-indigo-600 underline decoration-indigo-200 underline-offset-2">
              browse your files
            </span>
          </p>
        </div>
        <p className="text-xs text-slate-400">
          {ACCEPTED_EXTENSIONS_LABEL} · up to {pluralize(MAX_FILES_PER_UPLOAD, 'photo')} · max {MAX_FILE_SIZE_MB} MB
          each
        </p>
      </div>

      {upload.clientErrors.length > 0 && (
        <div className="mt-4 space-y-2" role="alert">
          {upload.clientErrors.map((error) => (
            <div
              key={error.id}
              className="flex animate-fade-in items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <p className="min-w-0 flex-1 break-words">
                <span className="font-semibold">{error.fileName}</span>
                <span className="text-amber-800"> — {error.reason}</span>
              </p>
              <button
                type="button"
                onClick={() => upload.dismissClientError(error.id)}
                aria-label={`Dismiss error for ${error.fileName}`}
                className="-mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-amber-600 transition hover:bg-amber-100 hover:text-amber-900"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {upload.staged.length > 0 && (
        <div className="mt-4 animate-fade-in rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-800">
                {pluralize(upload.staged.length, 'photo')} ready to upload
              </p>
              <p className="text-xs text-slate-500">Nothing is sent until you start the upload.</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={upload.clearStaged}
                disabled={isUploading}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-50"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => void upload.startUpload()}
                disabled={isUploading}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 active:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudUpload className="h-4 w-4" />}
                {isUploading
                  ? `Uploading… ${progress}%`
                  : `Upload & validate ${pluralize(upload.staged.length, 'photo')}`}
              </button>
            </div>
          </div>

          <ul className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
            {upload.staged.map((item) => (
              <li
                key={item.id}
                className="group relative aspect-square overflow-hidden rounded-lg border border-slate-200 bg-white"
              >
                {item.previewUrl ? (
                  <img src={item.previewUrl} alt={item.file.name} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-slate-100 to-slate-200 text-slate-500">
                    <ImageIcon className="h-5 w-5" />
                    <span className="text-[10px] font-semibold uppercase tracking-wide">HEIC</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => upload.removeStaged(item.id)}
                  disabled={isUploading}
                  aria-label={`Remove ${item.file.name}`}
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/95 text-slate-500 shadow-sm ring-1 ring-black/5 transition hover:bg-white hover:text-rose-600 disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/75 via-black/35 to-transparent px-1.5 pb-1 pt-4 text-[10px] font-medium text-white">
                  {item.file.name}
                </span>
              </li>
            ))}
          </ul>

          {isUploading && upload.uploadProgress !== null && (
            <div className="mt-3.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-[width] duration-200 ease-out"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                Uploading {progress}% — validation starts automatically as soon as the transfer finishes.
              </p>
            </div>
          )}
        </div>
      )}

      {upload.uploadError && (
        <div
          role="alert"
          className="mt-4 flex animate-fade-in items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
          <p className="min-w-0 flex-1">{upload.uploadError}</p>
        </div>
      )}
    </section>
  );
}
