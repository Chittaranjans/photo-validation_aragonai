import convert from 'heic-convert';
import sharp from 'sharp';

/** Raised when bytes passed the HEIC magic-byte check but cannot be decoded. */
export class HeicDecodeError extends Error {
  constructor(cause: unknown) {
    super('HEIC image could not be decoded');
    this.name = 'HeicDecodeError';
    this.cause = cause;
  }
}

/**
 * Converts a HEIC buffer to a JPEG buffer that browsers can preview and that
 * the rest of the pipeline can analyse.
 *
 * `heic-convert` handles the HEIC container (libheif compiled to WASM); `sharp`
 * then auto-orients from EXIF and re-encodes, which also strips metadata.
 */
export async function convertHeicToJpeg(heicBuffer: Buffer): Promise<Buffer> {
  let decoded: Uint8Array;
  try {
    decoded = await convert({ buffer: heicBuffer, format: 'JPEG', quality: 0.92 });
  } catch (error) {
    throw new HeicDecodeError(error);
  }

  try {
    return await sharp(Buffer.from(decoded))
      .rotate()
      .jpeg({ quality: 90, mozjpeg: true })
      .toBuffer();
  } catch (error) {
    throw new HeicDecodeError(error);
  }
}
