import { Router } from 'express';
import type { PrismaClient } from '@prisma/client';

/** GET /api/health — liveness + database connectivity probe. */
export function createHealthRouter(prisma: PrismaClient): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        status: 'ok',
        db: 'up',
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        status: 'error',
        db: 'down',
        timestamp: new Date().toISOString(),
      });
    }
  });

  return router;
}
