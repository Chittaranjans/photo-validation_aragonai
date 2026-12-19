import { useCallback, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { ImagePreviewModal } from './components/ImagePreviewModal';
import { ResultsView } from './components/ResultsView';
import { UploadHistory } from './components/UploadHistory';
import { UploadPanel } from './components/UploadPanel';
import { WhatWeCheck } from './components/WhatWeCheck';
import { findImageInResult, useImageUpload } from './hooks/useImageUpload';
import { useUploadHistory } from './hooks/useUploadHistory';

function UploadingPlaceholder() {
  return (
    <div className="flex animate-fade-in items-center gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/60 px-4 py-4 text-sm text-indigo-900">
      <Loader2 className="h-5 w-5 shrink-0 animate-spin text-indigo-500" />
      <p>
        Transferring your photos… validation starts the moment the upload completes and results stream in right
        here.
      </p>
    </div>
  );
}

export default function App() {
  const history = useUploadHistory();
  const upload = useImageUpload(history);
  const { deleteImage, openUpload } = upload;
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);

  const selectedImage = useMemo(
    () => findImageInResult(upload.result, selectedImageId),
    [upload.result, selectedImageId],
  );

  const handleOpenImage = useCallback((imageId: string) => setSelectedImageId(imageId), []);
  const handleClosePreview = useCallback(() => setSelectedImageId(null), []);
  const handleOpenHistory = useCallback(
    (uploadId: string) => {
      setSelectedImageId(null);
      openUpload(uploadId);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [openUpload],
  );
  const handleDeleteFromPreview = useCallback(
    (imageId: string) => {
      setSelectedImageId(null);
      void deleteImage(imageId);
    },
    [deleteImage],
  );

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px] bg-[radial-gradient(70%_60%_at_50%_0%,rgba(99,102,241,0.14),rgba(255,255,255,0)_70%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-px bg-gradient-to-r from-transparent via-indigo-300/60 to-transparent"
      />

      <Header />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 sm:px-6 lg:px-8">
        <UploadPanel upload={upload} />

        {upload.notice && (
          <div
            role="status"
            className="mt-4 flex animate-fade-in items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <p className="min-w-0 flex-1">{upload.notice}</p>
            <button
              type="button"
              onClick={upload.dismissNotice}
              aria-label="Dismiss notice"
              className="-mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-amber-600 transition hover:bg-amber-100 hover:text-amber-900"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="mt-8">
          {upload.result ? (
            <ResultsView upload={upload} onOpenImage={handleOpenImage} />
          ) : upload.phase === 'uploading' ? (
            <UploadingPlaceholder />
          ) : (
            <div className="space-y-10">
              <UploadHistory history={history} onOpen={handleOpenHistory} />
              <WhatWeCheck />
            </div>
          )}
        </div>
      </main>

      <Footer />

      {selectedImage && (
        <ImagePreviewModal
          image={selectedImage}
          deleting={upload.deletingIds.has(selectedImage.id)}
          onClose={handleClosePreview}
          onDelete={() => handleDeleteFromPreview(selectedImage.id)}
        />
      )}
    </div>
  );
}
