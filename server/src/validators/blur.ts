import sharp from 'sharp';

/**
 * Sharpness metric: variance of the 3×3 Laplacian response computed over the
 * interior pixels of a downscaled grayscale copy.
 *
 * A sharp photo has strong second derivatives at edges → high variance.
 * A blurry photo has soft gradients → low variance. Downscaling to a fixed
 * width makes the score comparable across resolutions.
 */
export async function measureLaplacianVariance(image: Buffer, analysisWidth: number): Promise<number> {
  const { data, info } = await sharp(image)
    .rotate()
    .greyscale()
    .resize({ width: analysisWidth })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  if (width < 3 || height < 3) return 0;

  const stride = channels;
  const at = (x: number, y: number): number => data[(y * width + x) * stride] ?? 0;

  let sum = 0;
  let sumOfSquares = 0;
  let count = 0;

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      // Kernel:     0  1  0
      //             1 -4  1
      //             0  1  0
      const laplacian = at(x, y - 1) + at(x - 1, y) - 4 * at(x, y) + at(x + 1, y) + at(x, y + 1);
      sum += laplacian;
      sumOfSquares += laplacian * laplacian;
      count += 1;
    }
  }

  if (count === 0) return 0;
  const mean = sum / count;
  return Math.max(0, sumOfSquares / count - mean * mean);
}
