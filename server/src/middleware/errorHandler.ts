import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import type { AppConfig } from '../config.js';
import { ApiError } from '../lib/errors.js';
import type { Logger } from '../lib/logger.js';

function megabytes(bytes: number): string {
  const value = bytes / (1024 * 1024);
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `No route matches ${req.method} ${req.path}.` },
  });
};

export function createErrorHandler(options: { upload: AppConfig['upload']; logger: Logger }): ErrorRequestHandler {
  return (error, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    if (error instanceof ApiError) {
      res.status(error.status).json({ error: { code: error.code, message: error.message } });
      return;
    }

    if (error instanceof multer.MulterError) {
      const { upload } = options;
      if (error.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({
          error: {
            code: 'FILE_TOO_LARGE',
            message: `Each file must be ${megabytes(upload.maxFileSizeBytes)} MB or smaller.`,
          },
        });
        return;
      }
      if (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE' || error.code === 'LIMIT_PART_COUNT') {
        res.status(400).json({
          error: {
            code: 'TOO_MANY_FILES',
            message: `Attach at most ${upload.maxFilesPerUpload} files using the "files" field.`,
          },
        });
        return;
      }
      res.status(400).json({ error: { code: 'INVALID_UPLOAD', message: error.message } });
      return;
    }

    options.logger.error('Unhandled request error', error);
    res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error. Please try again.' },
    });
  };
}
