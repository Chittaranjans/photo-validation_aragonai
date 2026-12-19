import { Router } from 'express';
import { nanoid } from 'nanoid';
import type { PrismaClient } from '@prisma/client';
import type { AppConfig } from '../config.js';
import { ApiError } from '../lib/errors.js';
import { sanitizeFilename } from '../lib/filename.js';
import type { Logger } from '../lib/logger.js';
import { serializeImage } from '../lib/serialize.js';
import { createUploadMiddleware } from '../middleware/upload.js';
import type { SequentialImageQueue } from '../services/uploadQueue.js';
import type { StorageProvider } from '../storage/types.js';
import { detectMimeType } from '../validators/magicBytes.js';
import { extensionForMime, MIME_CONTENT_TYPE } from '../validators/types.js';

export interface UploadsRouterDeps {
  prisma: PrismaClient;
  storage: StorageProvider;
  queue: SequentialImageQueue;
  config: AppConfig;
  logger: Logger;
}

export function createUploadsRouter(deps: UploadsRouterDeps): Router {
  const router = Router();
  const parseFiles = createUploadMiddleware(deps.config.upload);

  /**
   * POST /api/uploads — multipart upload (`files` field, 1..N files).
   * Stores blobs, bulk-inserts PENDING rows, enqueues background validation
   * and returns 202 immediately with the new upload id.
   */
  router.post('/', parseFiles, async (req, res) => {
    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length === 0) {
      throw new ApiError(400, 'NO_FILES', 'Attach at least one image using the "files" form field.');
    }

    const uploadId = nanoid();
    const prepared = files.map((file) => {
      const imageId = nanoid();
      const detectedMime = detectMimeType(file.buffer);
      const storageKey = `${uploadId}/${imageId}${extensionForMime(detectedMime)}`;
      return {
        id: imageId,
        storageKey,
        contentType: detectedMime ? MIME_CONTENT_TYPE[detectedMime] : 'application/octet-stream',
        originalName: sanitizeFilename(file.originalname),
        mimeType: detectedMime ?? 'application/octet-stream',
        fileSize: file.size,
        url: deps.storage.getUrl(storageKey),
        buffer: file.buffer,
      };
    });

    try {
      // Blob writes are I/O bound, so fan out; CPU-heavy validation stays sequential.
      await Promise.all(prepared.map((item) => deps.storage.upload(item.storageKey, item.buffer, item.contentType)));
    } catch (error) {
      deps.logger.error(`Storage write failed for upload ${uploadId}; rolling back`, error);
      await Promise.allSettled(prepared.map((item) => deps.storage.delete(item.storageKey)));
      throw new ApiError(502, 'STORAGE_UNAVAILABLE', 'Could not store the uploaded files. Please try again.');
    }

    try {
      await deps.prisma.$transaction([
        deps.prisma.upload.create({ data: { id: uploadId } }),
        deps.prisma.image.createMany({
          data: prepared.map((item) => ({
            id: item.id,
            uploadId,
            originalName: item.originalName,
            storageKey: item.storageKey,
            url: item.url,
            mimeType: item.mimeType,
            fileSize: item.fileSize,
            status: 'PENDING' as const,
          })),
        }),
      ]);
    } catch (error) {
      deps.logger.error(`Metadata insert failed for upload ${uploadId}; rolling back stored blobs`, error);
      await Promise.allSettled(prepared.map((item) => deps.storage.delete(item.storageKey)));
      throw error;
    }

    deps.queue.enqueue(prepared.map((item) => item.id));
    deps.logger.info(`Queued upload ${uploadId} with ${prepared.length} image(s)`);

    res.status(202).location(`/api/uploads/${uploadId}`).json({ uploadId });
  });

  /**
   * GET /api/uploads/:id — summary counts + images grouped for the UI
   * (`processing` covers both PENDING and PROCESSING). Uploads are capped at
   * 20 images, so the grouped payload is inherently bounded.
   */
  router.get('/:id', async (req, res) => {
    const uploadId = String(req.params.id);

    // One consistent snapshot: upload row + all its images (bounded to the per-upload file cap).
    const [upload, images] = await deps.prisma.$transaction([
      deps.prisma.upload.findUnique({ where: { id: uploadId }, select: { id: true, createdAt: true } }),
      deps.prisma.image.findMany({ where: { uploadId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    ]);

    if (!upload) {
      throw new ApiError(404, 'UPLOAD_NOT_FOUND', `Upload "${uploadId}" was not found.`);
    }

    const counts = { total: images.length, pending: 0, processing: 0, accepted: 0, rejected: 0 };
    const processing = [];
    const accepted = [];
    const rejected = [];
    for (const row of images) {
      const image = serializeImage(row);
      if (image.status === 'ACCEPTED') {
        accepted.push(image);
        counts.accepted += 1;
      } else if (image.status === 'REJECTED') {
        rejected.push(image);
        counts.rejected += 1;
      } else {
        processing.push(image);
        if (image.status === 'PENDING') counts.pending += 1;
        else counts.processing += 1;
      }
    }

    res.json({ upload, counts, groups: { processing, accepted, rejected } });
  });

  return router;
}
