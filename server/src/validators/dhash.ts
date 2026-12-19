import sharp from 'sharp';

export const DHASH_HEX_LENGTH = 16;
const DHASH_PATTERN = /^[0-9a-f]{16}$/;

/**
 * 64-bit difference hash (dHash).
 *
 * The image is reduced to a 9×8 grayscale grid; each of the 64 bits records
 * whether a pixel is brighter than its right-hand neighbour. Robust to
 * scaling and compression, cheap to compute, and small enough to store as a
 * 16-character hex string.
 */
export async function computeDHash(image: Buffer): Promise<string> {
  const { data, info } = await sharp(image)
    .rotate()
    .greyscale()
    .resize(9, 8, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, channels } = info;
  if (width !== 9) throw new Error(`Unexpected dHash buffer width: ${width}`);

  let hash = '';
  let nibble = 0;
  let bitsInNibble = 0;

  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const left = data[(y * width + x) * channels] ?? 0;
      const right = data[(y * width + x + 1) * channels] ?? 0;
      nibble = (nibble << 1) | (left > right ? 1 : 0);
      bitsInNibble += 1;
      if (bitsInNibble === 4) {
        hash += nibble.toString(16);
        nibble = 0;
        bitsInNibble = 0;
      }
    }
  }

  return hash;
}

/** Number of differing bits between two 64-bit hex hashes (0 = identical, 64 = opposite). */
export function hammingDistance(a: string, b: string): number {
  if (!DHASH_PATTERN.test(a) || !DHASH_PATTERN.test(b)) {
    throw new Error('hammingDistance expects two 16-character lowercase hex hashes');
  }
  let xor = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let distance = 0;
  while (xor > 0n) {
    distance += Number(xor & 1n);
    xor >>= 1n;
  }
  return distance;
}
