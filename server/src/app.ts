import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { PrismaClient } from '@prisma/client';
import type { AppConfig } from './config.js';
import type { Logger } from './lib/logger.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createHealthRouter } from './routes/health.js';
import { createImagesRouter } from './routes/images.js';
import { createUploadsRouter } from './routes/uploads.js';
import type { SequentialImageQueue } from './services/uploadQueue.js';
import { LocalStorageProvider, type StorageProvider } from './storage/types.js';

export interface AppDeps {
  config: AppConfig;
  prisma: PrismaClient;
  storage: StorageProvider;
  queue: SequentialImageQueue;
  logger: Logger;
}

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: deps.config.clientOrigins,
      methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      maxAge: 600,
    }),
  );

  if (deps.storage instanceof LocalStorageProvider) {
    // Local development blob hosting. `nosniff` + a sandboxed CSP guarantee that
    // uploaded bytes can never be interpreted as HTML/JS by the browser.
    app.use(
      '/files',
      express.static(deps.storage.rootDir, {
        index: false,
        redirect: false,
        dotfiles: 'ignore',
        setHeaders: (res) => {
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        },
      }),
    );
  }

  app.use('/api/health', createHealthRouter(deps.prisma));
  app.use(
    '/api/uploads',
    createUploadsRouter({
      prisma: deps.prisma,
      storage: deps.storage,
      queue: deps.queue,
      config: deps.config,
      logger: deps.logger,
    }),
  );
  app.use('/api/images', createImagesRouter({ prisma: deps.prisma, storage: deps.storage, logger: deps.logger }));

  app.use(notFoundHandler);
  app.use(createErrorHandler({ upload: deps.config.upload, logger: deps.logger }));

  return app;
}
