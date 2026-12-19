import { Prisma, type Image as ImageRow, type PrismaClient } from '@prisma/client';
import { ImageDeletedError } from '../lib/errors.js';
import type { Logger } from '../lib/logger.js';
import type { StorageProvider } from '../storage/types.js';
import type { FaceDetector } from '../validators/face/types.js';
import { createPipelineState, runValidationPipeline, type PipelineOutcome, type PipelineState } from '../validators/pipeline.js';
import type { ValidationThresholds } from '../validators/types.js';

export interface ProcessImageDeps {
  prisma: PrismaClient;
  storage: StorageProvider;
  faceDetector: FaceDetector;
  thresholds: ValidationThresholds;
  logger: Logger;
}

const PROCESSING_ERROR_MESSAGE = 'Something went wrong while validating this photo. Please try uploading it again.';

/**
 * Validates one PENDING image through the pipeline and persists the outcome.
 * Never throws: unexpected failures are logged and recorded as PROCESSING_ERROR
 * so an image can never be stuck in PROCESSING.
 */
export async function processImage(imageId: string, deps: ProcessImageDeps): Promise<void> {
  // Atomically claim the row — guards against double-processing (e.g. stale re-queue).
  const claim = await deps.prisma.image.updateMany({
    where: { id: imageId, status: 'PENDING' },
    data: { status: 'PROCESSING' },
  });
  if (claim.count === 0) return;

  const row = await deps.prisma.image.findUnique({ where: { id: imageId } });
  if (!row) return;

  let state: PipelineState | null = null;
  try {
    const buffer = await deps.storage.download(row.storageKey);
    state = createPipelineState({
      imageId: row.id,
      uploadId: row.uploadId,
      storageKey: row.storageKey,
      url: row.url,
      buffer,
    });

    const outcome = await runValidationPipeline(state, {
      storage: deps.storage,
      faceDetector: deps.faceDetector,
      thresholds: deps.thresholds,
      getAcceptedHashes: async () => {
        const accepted = await deps.prisma.image.findMany({
          where: { status: 'ACCEPTED', perceptualHash: { not: null } },
          select: { perceptualHash: true },
        });
        return accepted.map((acceptedImage) => acceptedImage.perceptualHash as string);
      },
      onConverted: async ({ storageKey, url }) => {
        const updated = await deps.prisma.image.updateMany({
          where: { id: row.id },
          data: { storageKey, url, mimeType: 'image/jpeg' },
        });
        return updated.count > 0;
      },
      warn: (message, meta) => deps.logger.warn(message, meta),
    });

    await persistOutcome(row, state, outcome, deps);
  } catch (error) {
    if (error instanceof ImageDeletedError) {
      deps.logger.info(`Image ${imageId} was deleted while processing; aborting`);
      return;
    }
    deps.logger.error(`Processing failed for image ${imageId}`, error);
    try {
      await persistOutcome(row, state, { passed: false, code: 'PROCESSING_ERROR', reason: PROCESSING_ERROR_MESSAGE }, deps);
    } catch (persistError) {
      deps.logger.error(`Failed to record processing error for image ${imageId}`, persistError);
    }
  }
}

async function persistOutcome(
  row: ImageRow,
  state: PipelineState | null,
  outcome: PipelineOutcome | { passed: false; code: 'PROCESSING_ERROR'; reason: string },
  deps: ProcessImageDeps,
): Promise<void> {
  const data: Prisma.ImageUpdateManyMutationInput = {
    status: outcome.passed ? 'ACCEPTED' : 'REJECTED',
    rejectionCode: outcome.passed ? null : outcome.code,
    rejectionReason: outcome.passed ? null : outcome.reason,
  };

  if (state) {
    if (state.width !== undefined && state.height !== undefined) {
      data.width = state.width;
      data.height = state.height;
    }
    if (state.perceptualHash) {
      data.perceptualHash = state.perceptualHash;
    }
    if (state.converted) {
      data.storageKey = state.storageKey;
      data.url = state.url;
      data.mimeType = 'image/jpeg';
    } else if (state.detectedMimeType === 'image/jpeg' || state.detectedMimeType === 'image/png') {
      data.mimeType = state.detectedMimeType;
    }
    data.metadata = Object.keys(state.metrics).length > 0 ? ({ ...state.metrics } as Prisma.InputJsonObject) : Prisma.DbNull;
  }

  const updated = await deps.prisma.image.updateMany({ where: { id: row.id }, data });
  if (updated.count === 0) {
    // Row was deleted while we were finishing up — make sure a converted blob is not left behind.
    if (state?.converted) {
      await deps.storage.delete(state.storageKey).catch((error) => deps.logger.warn(`Failed to clean up converted blob ${state.storageKey}`, error));
    }
    return;
  }

  deps.logger.info(`Image ${row.id} → ${outcome.passed ? 'ACCEPTED' : `REJECTED (${outcome.code})`}`, state?.metrics);
}

/**
 * Recovers work interrupted by a crash/restart: rows left in PROCESSING are
 * reset to PENDING (processing is idempotent) and everything PENDING is queued.
 */
export async function requeueStaleImages(prisma: PrismaClient, queue: { enqueue(ids: string[]): void }, logger: Logger): Promise<number> {
  const reset = await prisma.image.updateMany({ where: { status: 'PROCESSING' }, data: { status: 'PENDING' } });
  if (reset.count > 0) {
    logger.warn(`Reset ${reset.count} image(s) left in PROCESSING by a previous run back to PENDING`);
  }
  const pending = await prisma.image.findMany({
    where: { status: 'PENDING' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });
  if (pending.length > 0) {
    logger.info(`Re-queueing ${pending.length} unfinished image(s)`);
    queue.enqueue(pending.map((image) => image.id));
  }
  return pending.length;
}
