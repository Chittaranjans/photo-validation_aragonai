import { nanoid } from 'nanoid';
import { ImageDeletedError } from '../lib/errors.js';
import type { StorageProvider } from '../storage/types.js';
import { measureLaplacianVariance } from './blur.js';
import { computeDHash, hammingDistance } from './dhash.js';
import { readOrientedDimensions } from './dimensions.js';
import type { FaceDetector } from './face/types.js';
import { convertHeicToJpeg, HeicDecodeError } from './heic.js';
import { detectMimeType } from './magicBytes.js';
import {
  MIME_EXTENSION,
  roundTo,
  type AllowedMimeType,
  type ImageDebugMetrics,
  type ValidationThresholds,
} from './types.js';

export type PipelineRejectionCode =
  | 'INVALID_FORMAT'
  | 'TOO_SMALL'
  | 'BLURRY'
  | 'DUPLICATE'
  | 'MULTIPLE_FACES'
  | 'FACE_TOO_SMALL'
  | 'NO_FACE';

export type PipelineOutcome =
  | { passed: true }
  | { passed: false; code: PipelineRejectionCode; reason: string };

/** Mutable working state for one image as it moves through the pipeline. */
export interface PipelineState {
  imageId: string;
  uploadId: string;
  originalStorageKey: string;
  /** Raw bytes as originally uploaded. */
  buffer: Buffer;
  /** Encoded bytes used for every analysis step (JPEG for converted HEICs, otherwise `buffer`). */
  workingBuffer: Buffer;
  /** Storage key / public URL of the object that should back this image after processing. */
  storageKey: string;
  url: string;
  converted: boolean;
  detectedMimeType: AllowedMimeType | null;
  width?: number;
  height?: number;
  perceptualHash?: string;
  metrics: ImageDebugMetrics;
}

export interface PipelineDeps {
  storage: StorageProvider;
  faceDetector: FaceDetector;
  thresholds: ValidationThresholds;
  /** dHash values of all ACCEPTED images (including ones accepted earlier in this upload). */
  getAcceptedHashes: () => Promise<string[]>;
  /**
   * Persists the converted JPEG location for a HEIC image. Called before the
   * remaining checks so clients can show a preview and a crash mid-pipeline
   * leaves the row pointing at a valid object. Resolves `false` if the image
   * row no longer exists (deleted concurrently).
   */
  onConverted: (converted: { storageKey: string; url: string }) => Promise<boolean>;
  warn?: (message: string, meta?: unknown) => void;
}

export interface CreatePipelineStateInput {
  imageId: string;
  uploadId: string;
  storageKey: string;
  url: string;
  buffer: Buffer;
}

export function createPipelineState(input: CreatePipelineStateInput): PipelineState {
  return {
    imageId: input.imageId,
    uploadId: input.uploadId,
    originalStorageKey: input.storageKey,
    buffer: input.buffer,
    workingBuffer: input.buffer,
    storageKey: input.storageKey,
    url: input.url,
    converted: false,
    detectedMimeType: null,
    metrics: {},
  };
}

function formatKb(bytes: number): string {
  const kb = bytes / 1024;
  return kb >= 10 ? `${Math.round(kb)}` : kb.toFixed(1);
}

function formatPercent(ratio: number): string {
  const percent = ratio * 100;
  return `${percent >= 1 ? percent.toFixed(1) : percent.toFixed(2)}%`;
}

async function safeDelete(storage: StorageProvider, key: string, warn?: PipelineDeps['warn']): Promise<void> {
  try {
    await storage.delete(key);
  } catch (error) {
    warn?.(`Failed to remove storage object "${key}"`, error);
  }
}

function rejection(code: PipelineRejectionCode, reason: string): PipelineOutcome {
  return { passed: false, code, reason };
}

/**
 * Runs the validation steps cheapest-first and short-circuits on the first
 * failure. Steps:
 *   1. Magic-byte format check (JPG/PNG/HEIC) + HEIC → JPEG conversion
 *   2. Minimum file size and pixel dimensions
 *   3. Laplacian-variance blur detection
 *   4. dHash duplicate detection against accepted images
 *   5. Face count / face size rules
 *
 * Throws on unexpected infrastructure errors (e.g. storage offline), which the
 * caller records as PROCESSING_ERROR.
 */
export async function runValidationPipeline(state: PipelineState, deps: PipelineDeps): Promise<PipelineOutcome> {
  // ── 1. Format (magic bytes) + HEIC conversion ────────────────────────────────
  const detected = detectMimeType(state.buffer);
  state.detectedMimeType = detected;
  if (!detected) {
    return rejection('INVALID_FORMAT', 'Unsupported file type. Only JPG, PNG, and HEIC images are accepted.');
  }

  if (detected === 'image/heic') {
    let jpeg: Buffer;
    try {
      jpeg = await convertHeicToJpeg(state.buffer);
    } catch (error) {
      if (error instanceof HeicDecodeError) {
        return rejection('INVALID_FORMAT', 'This HEIC file could not be decoded. It may be corrupted — try exporting it as JPG.');
      }
      throw error;
    }

    const convertedKey = `${state.uploadId}/${nanoid()}${MIME_EXTENSION['image/jpeg']}`;
    await deps.storage.upload(convertedKey, jpeg, 'image/jpeg');
    const convertedUrl = deps.storage.getUrl(convertedKey);

    let rowExists: boolean;
    try {
      rowExists = await deps.onConverted({ storageKey: convertedKey, url: convertedUrl });
    } catch (error) {
      await safeDelete(deps.storage, convertedKey, deps.warn);
      throw error;
    }
    if (!rowExists) {
      await safeDelete(deps.storage, convertedKey, deps.warn);
      throw new ImageDeletedError(state.imageId);
    }

    // The original HEIC is no longer referenced by any row.
    await safeDelete(deps.storage, state.originalStorageKey, deps.warn);

    state.workingBuffer = jpeg;
    state.storageKey = convertedKey;
    state.url = convertedUrl;
    state.converted = true;
  }

  // ── 2. File size & resolution ────────────────────────────────────────────────
  const { minFileSizeBytes, minDimensionPx } = deps.thresholds;
  if (state.buffer.length < minFileSizeBytes) {
    return rejection('TOO_SMALL', `File is too small (${formatKb(state.buffer.length)} KB). Minimum size is ${formatKb(minFileSizeBytes)} KB.`);
  }

  const dimensions = await readOrientedDimensions(state.workingBuffer);
  if (!dimensions) {
    return rejection('INVALID_FORMAT', 'Image data could not be decoded. The file may be corrupted.');
  }
  state.width = dimensions.width;
  state.height = dimensions.height;
  if (dimensions.width < minDimensionPx || dimensions.height < minDimensionPx) {
    return rejection(
      'TOO_SMALL',
      `Image is too small (${dimensions.width}×${dimensions.height} px). Minimum resolution is ${minDimensionPx}×${minDimensionPx} px.`,
    );
  }

  // ── 3. Blur detection (3×3 Laplacian variance) ──────────────────────────────
  const blurScore = await measureLaplacianVariance(state.workingBuffer, deps.thresholds.blurAnalysisWidth);
  state.metrics.blurScore = roundTo(blurScore, 2);
  if (blurScore < deps.thresholds.blurThreshold) {
    return rejection(
      'BLURRY',
      `Photo is too blurry or out of focus (sharpness score ${state.metrics.blurScore}, minimum ${deps.thresholds.blurThreshold}).`,
    );
  }

  // ── 4. Perceptual hash + duplicate detection ────────────────────────────────
  const hash = await computeDHash(state.workingBuffer);
  state.perceptualHash = hash;
  const acceptedHashes = await deps.getAcceptedHashes();
  let closestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of acceptedHashes) {
    closestDistance = Math.min(closestDistance, hammingDistance(hash, candidate));
  }
  if (Number.isFinite(closestDistance)) {
    state.metrics.hammingDistance = closestDistance;
    if (closestDistance <= deps.thresholds.duplicateHammingThreshold) {
      return rejection('DUPLICATE', 'This looks like a duplicate of a photo that was already accepted.');
    }
  }

  // ── 5. Face detection rules ─────────────────────────────────────────────────
  const face = await deps.faceDetector.detect(state.workingBuffer);
  state.metrics.faceCount = face.faceCount;
  state.metrics.faceAreaRatio = roundTo(face.largestFaceAreaRatio, 4);

  if (face.faceCount === 0) {
    return rejection('NO_FACE', 'No face detected. Upload a clear photo showing one person.');
  }
  if (face.faceCount > 1) {
    return rejection('MULTIPLE_FACES', `${face.faceCount} faces detected. Upload a photo with only one person.`);
  }
  if (face.largestFaceAreaRatio < deps.thresholds.minFaceAreaRatio) {
    return rejection(
      'FACE_TOO_SMALL',
      `Face is too small in the frame (${formatPercent(face.largestFaceAreaRatio)} of the image; minimum ${formatPercent(deps.thresholds.minFaceAreaRatio)}). Move closer to the camera.`,
    );
  }

  return { passed: true };
}
