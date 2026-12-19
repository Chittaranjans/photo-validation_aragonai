import type { UploadedImage } from '../types';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatPercent(ratio: number): string {
  const percent = ratio * 100;
  return `${percent >= 1 ? percent.toFixed(1) : percent.toFixed(2)}%`;
}

export function formatDimensions(image: Pick<UploadedImage, 'width' | 'height'>): string | null {
  if (!image.width || !image.height) return null;
  return `${image.width}×${image.height}`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export interface MetricDetail {
  short: string;
  long: string;
}

export function describeMetrics(image: UploadedImage): MetricDetail[] {
  const metrics = image.metadata;
  if (!metrics) return [];
  const details: MetricDetail[] = [];
  if (typeof metrics.blurScore === 'number') {
    details.push({
      short: `sharp ${metrics.blurScore.toFixed(1)}`,
      long: `Sharpness (Laplacian variance): ${metrics.blurScore.toFixed(2)}`,
    });
  }
  if (typeof metrics.faceCount === 'number') {
    details.push({
      short: `faces ${metrics.faceCount}`,
      long: `Faces detected: ${metrics.faceCount}`,
    });
  }
  if (typeof metrics.faceAreaRatio === 'number') {
    details.push({
      short: `face ${formatPercent(metrics.faceAreaRatio)}`,
      long: `Largest face covers ${formatPercent(metrics.faceAreaRatio)} of the frame`,
    });
  }
  if (typeof metrics.hammingDistance === 'number') {
    details.push({
      short: `Δ ${metrics.hammingDistance}`,
      long: `Perceptual-hash distance to the closest accepted photo: ${metrics.hammingDistance}`,
    });
  }
  return details;
}

export function isHeicMime(mimeType: string): boolean {
  return mimeType === 'image/heic' || mimeType === 'image/heif';
}

export function isRenderableMime(mimeType: string): boolean {
  return mimeType === 'image/jpeg' || mimeType === 'image/png';
}
