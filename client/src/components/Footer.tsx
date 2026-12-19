import { MAX_FILES_PER_UPLOAD, MAX_FILE_SIZE_MB } from '../lib/constants';

export function Footer() {
  return (
    <footer className="border-t border-slate-200/80 bg-white/60">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-1.5 px-4 py-5 text-xs text-slate-400 sm:flex-row sm:px-6 lg:px-8">
        <p>Aragon.ai · Avatar training photo validation</p>
        <p>
          Background validation · {MAX_FILES_PER_UPLOAD} photos per batch · up to {MAX_FILE_SIZE_MB} MB each
        </p>
      </div>
    </footer>
  );
}
