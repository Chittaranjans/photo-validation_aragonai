export type AllowedMimeType = 'image/jpeg' | 'image/png' | 'image/heic';

export const MIME_EXTENSION: Record<AllowedMimeType, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/heic': '.heic',
};

export const MIME_CONTENT_TYPE: Record<AllowedMimeType, string> = {
  'image/jpeg': 'image/jpeg',
  'image/png': 'image/png',
  'image/heic': 'image/heic',
};

/** Extension used for server-generated storage keys (never taken from client input). */
export function extensionForMime(mime: string | null): string {
  return mime && mime in MIME_EXTENSION ? MIME_EXTENSION[mime as AllowedMimeType] : '.bin';
}

export const REJECTION_CODES = [
  'INVALID_FORMAT',
  'TOO_SMALL',
  'BLURRY',
  'DUPLICATE',
  'MULTIPLE_FACES',
  'FACE_TOO_SMALL',
  'NO_FACE',
  'PROCESSING_ERROR',
] as const;

export type RejectionCode = (typeof REJECTION_CODES)[number];

/** Debug/audit metrics persisted to `Image.metadata` (Json). */
export interface ImageDebugMetrics {
  blurScore?: number;
  faceCount?: number;
  faceAreaRatio?: number;
  hammingDistance?: number;
}

export interface ValidationThresholds {
  minFileSizeBytes: number;
  minDimensionPx: number;
  blurThreshold: number;
  blurAnalysisWidth: number;
  duplicateHammingThreshold: number;
  minFaceAreaRatio: number;
}

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
