import { FileImage, Focus, Layers, Maximize2, Scan, ScanFace } from 'lucide-react';
import { MAX_FILE_SIZE_MB, MAX_FILES_PER_UPLOAD } from '../lib/constants';
import { pluralize } from '../lib/format';

const CHECKS = [
  {
    icon: FileImage,
    title: 'File format',
    description:
      'Reads the file signature, not just the extension. JPG, PNG, and HEIC are supported — HEIC photos are converted to JPEG automatically.',
  },
  {
    icon: Maximize2,
    title: 'Resolution & size',
    description: `Each photo must be at least 512 × 512 px and 10 KB, and no larger than ${MAX_FILE_SIZE_MB} MB. Up to ${pluralize(MAX_FILES_PER_UPLOAD, 'photo')} per batch.`,
  },
  {
    icon: Focus,
    title: 'Sharpness',
    description:
      'A Laplacian-variance pass measures edge detail and rejects blurry or out-of-focus photos with the exact sharpness score.',
  },
  {
    icon: Layers,
    title: 'Duplicates',
    description:
      'A perceptual hash (dHash) compares every photo against the accepted ones, catching re-uploads and near-identical shots.',
  },
  {
    icon: ScanFace,
    title: 'Exactly one face',
    description:
      'Every photo must show one clearly visible face. Group shots and photos without a detectable face are rejected.',
  },
  {
    icon: Scan,
    title: 'Face size',
    description:
      'The face must fill at least 4% of the frame, so distant or tiny faces are rejected before they hurt your avatar.',
  },
] as const;

export function WhatWeCheck() {
  return (
    <section aria-label="What we check" className="animate-slide-up">
      <div className="mb-4 max-w-2xl">
        <h2 className="text-lg font-bold tracking-tight text-slate-900">What every photo goes through</h2>
        <p className="mt-1 text-sm text-slate-500">
          Checks run cheapest-first and stop at the first failure, so each rejected photo shows the most relevant
          reason. Results stream in as validation finishes.
        </p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {CHECKS.map(({ icon: Icon, title, description }) => (
          <li
            key={title}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Icon className="h-4 w-4" />
            </span>
            <h3 className="mt-3 text-sm font-semibold text-slate-900">{title}</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-slate-500">{description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
