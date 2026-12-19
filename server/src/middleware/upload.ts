import multer from 'multer';
import type { AppConfig } from '../config.js';

/**
 * multipart/form-data parser for `POST /api/uploads`.
 * Files are held in memory only for the duration of the request (caps are
 * enforced by multer before a buffer grows past the limit).
 */
export function createUploadMiddleware(uploadConfig: AppConfig['upload']) {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: uploadConfig.maxFileSizeBytes,
      files: uploadConfig.maxFilesPerUpload,
      parts: uploadConfig.maxFilesPerUpload + 10,
    },
  }).array('files', uploadConfig.maxFilesPerUpload);
}
