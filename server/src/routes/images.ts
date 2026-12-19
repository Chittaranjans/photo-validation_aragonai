import { Router } from 'express';
import { Prisma, type PrismaClient } from '@prisma/client';
import { ApiError } from '../lib/errors.js';
import type { Logger } from '../lib/logger.js';
import { serializeImage } from '../lib/serialize.js';
import type { StorageProvider } from '../storage/types.js';

const STATUS_FILTERS = ['PENDING', 'PROCESSING', 'ACCEPTED', 'REJECTED'] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

function singleQuery(value: unknown, name: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new ApiError(400, 'INVALID_QUERY', `"${name}" must be provided at most once.`);
  }
  return value;
}

function parseLimit(raw: string | undefined): number {
  if (raw === undefined || raw === '') return DEFAULT_LIMIT;
  if (!/^\d+$/.test(raw)) {
    throw new ApiError(400, 'INVALID_QUERY', `"limit" must be an integer between 1 and ${MAX_LIMIT}.`);
  }
  const limit = Number(raw);
  if (limit < 1 || limit > MAX_LIMIT) {
    throw new ApiError(400, 'INVALID_QUERY', `"limit" must be an integer between 1 and ${MAX_LIMIT}.`);
  }
  return limit;
}

export interface ImagesRouterDeps {
  prisma: PrismaClient;
  storage: StorageProvider;
  logger: Logger;
}

export function createImagesRouter(deps: ImagesRouterDeps): Router {
  const router = Router();

  /**
   * GET /api/images — cursor-paginated list, newest first.
   * Filters: ?uploadId= ?status=   Pagination: ?limit= (1..100) ?cursor=<imageId>
   */
  router.get('/', async (req, res) => {
    const uploadId = singleQuery(req.query.uploadId, 'uploadId');
    const status = singleQuery(req.query.status, 'status');
    const cursor = singleQuery(req.query.cursor, 'cursor');
    const limit = parseLimit(singleQuery(req.query.limit, 'limit'));

    if (status !== undefined && !STATUS_FILTERS.includes(status as StatusFilter)) {
      throw new ApiError(400, 'INVALID_QUERY', `"status" must be one of ${STATUS_FILTERS.join(', ')}.`);
    }

    const where: Prisma.ImageWhereInput = {
      ...(uploadId ? { uploadId } : {}),
      ...(status ? { status: status as StatusFilter } : {}),
    };

    let rows;
    try {
      rows = await deps.prisma.image.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new ApiError(400, 'INVALID_CURSOR', `No image exists with cursor "${cursor}".`);
      }
      throw error;
    }

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const items = page.map(serializeImage);

    res.json({
      items,
      nextCursor: hasMore ? (items[items.length - 1]?.id ?? null) : null,
      hasMore,
    });
  });

  /** GET /api/images/:id — single image metadata + validation details. */
  router.get('/:id', async (req, res) => {
    const imageId = String(req.params.id);
    const image = await deps.prisma.image.findUnique({ where: { id: imageId } });
    if (!image) {
      throw new ApiError(404, 'IMAGE_NOT_FOUND', `Image "${imageId}" was not found.`);
    }
    res.json({ image: serializeImage(image) });
  });

  /**
   * DELETE /api/images/:id — removes the database row first (user-visible
   * state) and then the stored blob. A failed blob delete is logged; the
   * object is orphaned for a storage-lifecycle job rather than failing the request.
   */
  router.delete('/:id', async (req, res) => {
    const imageId = String(req.params.id);
    const image = await deps.prisma.image.findUnique({
      where: { id: imageId },
      select: { id: true, storageKey: true },
    });
    if (!image) {
      throw new ApiError(404, 'IMAGE_NOT_FOUND', `Image "${imageId}" was not found.`);
    }

    try {
      await deps.prisma.image.delete({ where: { id: image.id } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new ApiError(404, 'IMAGE_NOT_FOUND', `Image "${imageId}" was not found.`);
      }
      throw error;
    }

    try {
      await deps.storage.delete(image.storageKey);
    } catch (error) {
      deps.logger.warn(`Deleted row ${image.id} but failed to remove blob "${image.storageKey}"`, error);
    }

    res.status(204).end();
  });

  return router;
}
