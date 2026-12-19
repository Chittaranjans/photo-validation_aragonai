import type { Image as ImageRow } from '@prisma/client';

/** Public API shape of an image. Internal storage keys are intentionally omitted. */
export function serializeImage(image: ImageRow) {
  return {
    id: image.id,
    uploadId: image.uploadId,
    originalName: image.originalName,
    url: image.url,
    mimeType: image.mimeType,
    fileSize: image.fileSize,
    width: image.width,
    height: image.height,
    status: image.status,
    rejectionCode: image.rejectionCode,
    rejectionReason: image.rejectionReason,
    perceptualHash: image.perceptualHash,
    metadata: image.metadata,
    createdAt: image.createdAt,
    updatedAt: image.updatedAt,
  };
}

export type SerializedImage = ReturnType<typeof serializeImage>;
