import { Focus, Image as ImageIcon, Maximize2, ScanFace, ShieldCheck, Sparkles } from 'lucide-react';

const HIGHLIGHTS = [
  { icon: ScanFace, label: 'Exactly one face' },
  { icon: Focus, label: 'Sharp & in focus' },
  { icon: Maximize2, label: '≥ 512 × 512 px' },
  { icon: ImageIcon, label: 'JPG, PNG or HEIC' },
] as const;

export function Header() {
  return (
    <header className="relative">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-6 lg:px-8">
        <a href="/" className="flex items-center gap-2.5" aria-label="Aragon.ai photo validation home">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/25">
            <Sparkles className="h-4 w-4" />
          </span>
          <span className="text-[15px] font-bold tracking-tight text-slate-900">
            aragon<span className="text-indigo-600">.ai</span>
          </span>
        </a>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/80 px-3 py-1.5 text-xs font-medium text-slate-600 shadow-sm backdrop-blur">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
          <span className="hidden sm:inline">Photo Upload &amp; Validation</span>
          <span className="sm:hidden">Photo validation</span>
        </span>
      </div>

      <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-5 sm:px-6 sm:pb-10 sm:pt-8 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">Avatar training photos</p>
          <h1 className="mt-2.5 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]">
            Upload your photos. We check every one{' '}
            <span className="bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text text-transparent">
              before training.
            </span>
          </h1>
          <p className="mt-3.5 max-w-2xl text-base leading-relaxed text-slate-500 sm:text-lg">
            Drop in your best shots — each photo is validated automatically for format, sharpness, duplicates, and
            face rules. Accepted photos are ready for your avatar; rejected ones tell you exactly why.
          </p>
          <ul className="mt-5 flex flex-wrap gap-2" aria-label="Photo requirements">
            {HIGHLIGHTS.map(({ icon: Icon, label }) => (
              <li
                key={label}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/80 px-3 py-1.5 text-xs font-medium text-slate-600 shadow-sm backdrop-blur"
              >
                <Icon className="h-3.5 w-3.5 text-indigo-500" />
                {label}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </header>
  );
}
