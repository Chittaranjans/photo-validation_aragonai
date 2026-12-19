import sharp from 'sharp';

export interface OrientedDimensions {
  width: number;
  height: number;
}

/**
 * Reads pixel dimensions as a viewer would see them: for JPEGs with EXIF
 * orientation 5–8, sharp reports the raw sensor dimensions, so width/height
 * are swapped to match the upright image.
 *
 * Returns `null` when the bytes cannot be decoded by sharp.
 */
export async function readOrientedDimensions(image: Buffer): Promise<OrientedDimensions | null> {
  try {
    const metadata = await sharp(image).metadata();
    const { width, height } = metadata;
    if (!width || !height) return null;
    const rotated = (metadata.orientation ?? 1) >= 5;
    return rotated ? { width: height, height: width } : { width, height };
  } catch {
    return null;
  }
}
