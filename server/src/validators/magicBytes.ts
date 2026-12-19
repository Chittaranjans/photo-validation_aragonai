import type { AllowedMimeType } from './types.js';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * ISO-BMFF major brands that identify HEIC/HEIF still images. `avif`/`avis` are
 * deliberately absent: AVIF is not an accepted upload format.
 */
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs']);

/** Generic HEIF container brands: only accepted when a compatible brand is HEIC. */
const HEIF_GENERIC_BRANDS = new Set(['mif1', 'msf1']);

function detectHeic(buffer: Buffer): 'image/heic' | null {
  if (buffer.length < 12) return null;
  if (buffer.toString('latin1', 4, 8) !== 'ftyp') return null;

  const declaredSize = buffer.readUInt32BE(0);
  // Per ISO 14496-12 a size of 0 means "extends to end of file"; a box that
  // claims to be larger than the buffer is truncated and therefore invalid.
  if (declaredSize !== 0 && declaredSize > buffer.length) return null;
  const boxSize = declaredSize === 0 ? buffer.length : declaredSize;
  // Smallest valid ftyp box: size(4) + 'ftyp'(4) + major(4) + minor(4).
  if (boxSize < 16) return null;

  const majorBrand = buffer.toString('latin1', 8, 12);
  if (HEIC_BRANDS.has(majorBrand)) return 'image/heic';
  if (!HEIF_GENERIC_BRANDS.has(majorBrand)) return null;

  // ftyp layout: [size(4)][ftyp(4)][major(4)][minor(4)][compatible...]
  for (let offset = 16; offset + 4 <= boxSize; offset += 4) {
    if (HEIC_BRANDS.has(buffer.toString('latin1', offset, offset + 4))) return 'image/heic';
  }
  return null;
}

/**
 * Detects the real media type from the file's magic bytes.
 * Client-supplied MIME types and file extensions are never consulted.
 */
export function detectMimeType(buffer: Buffer): AllowedMimeType | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buffer.length >= PNG_SIGNATURE.length && buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return 'image/png';
  }
  return detectHeic(buffer);
}
