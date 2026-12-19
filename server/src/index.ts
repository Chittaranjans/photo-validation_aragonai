import { createApp } from './app.js';
import { loadConfig, loadFaceModelDir } from './config.js';
import { createPrismaClient } from './db.js';
import { logger } from './lib/logger.js';
import { processImage, requeueStaleImages } from './services/imageProcessor.js';
import { SequentialImageQueue } from './services/uploadQueue.js';
import { createStorageProvider } from './storage/index.js';
import { TfjsFaceDetector } from './validators/face/tfjsFaceDetector.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const prisma = createPrismaClient();
  const storage = createStorageProvider(config.storage);

  const faceDetector = new TfjsFaceDetector({ modelDir: loadFaceModelDir() });
  try {
    await faceDetector.warmup();
  } catch (error) {
    throw new Error(
      `Failed to load the face detection model from "${loadFaceModelDir()}". Run "npm run build:face" and verify FACE_MODEL_DIR.`,
      { cause: error },
    );
  }

  const queue = new SequentialImageQueue(
    (imageId) => processImage(imageId, { prisma, storage, faceDetector, thresholds: config.validation, logger }),
    logger,
  );

  const app = createApp({ config, prisma, storage, queue, logger });

  // Resume anything a previous process left behind before accepting new traffic.
  await requeueStaleImages(prisma, queue, logger);

  const server = app.listen(config.port, () => {
    logger.info(`API listening on http://localhost:${config.port} (storage: ${storage.kind}, face model: ${faceDetector.name})`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received — finishing in-flight work before exit`);
    server.close();
    const forceExit = setTimeout(() => {
      logger.warn('Graceful shutdown timed out; exiting');
      process.exit(1);
    }, 15_000);
    forceExit.unref();
    await queue.onIdle();
    await prisma.$disconnect();
    clearTimeout(forceExit);
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  logger.error('Server failed to start', error);
  process.exit(1);
});
