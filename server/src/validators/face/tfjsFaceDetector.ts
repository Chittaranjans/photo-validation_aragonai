import sharp from 'sharp';
import { loadFaceApiVendor, type FaceApiVendor } from './faceApiVendor.js';
import type { FaceDetector, FaceDetectionResult } from './types.js';

export interface TfjsFaceDetectorOptions {
  /** Directory containing tiny_face_detector_model.bin + weights manifest. */
  modelDir: string;
  /** Images are downscaled to this width before detection (speed vs. recall). */
  inferenceWidth?: number;
  /** TinyFaceDetector input size, must be a multiple of 32 (320 is ~2.5× faster than 416 on CPU). */
  inputSize?: number;
  /** Detections below this confidence are ignored. */
  scoreThreshold?: number;
}

/**
 * FaceDetector backed by @vladmandic/face-api's TinyFaceDetector running on
 * pure-JS TensorFlow.js (CPU backend).
 *
 * The model is loaded lazily once per process; inference is synchronous CPU
 * work, which is why the upload queue processes images strictly one at a time.
 */
export class TfjsFaceDetector implements FaceDetector {
  readonly name = 'tfjs-tiny-face-detector';
  private readonly inferenceWidth: number;
  private readonly inputSize: number;
  private readonly scoreThreshold: number;
  private vendorPromise: Promise<FaceApiVendor> | null = null;

  constructor(private readonly options: TfjsFaceDetectorOptions) {
    this.inferenceWidth = options.inferenceWidth ?? 640;
    this.inputSize = options.inputSize ?? 320;
    this.scoreThreshold = options.scoreThreshold ?? 0.5;
  }

  private async vendor(): Promise<FaceApiVendor> {
    if (!this.vendorPromise) {
      this.vendorPromise = (async () => {
        const vendor = loadFaceApiVendor();
        await vendor.nets.tinyFaceDetector.loadFromDisk(this.options.modelDir);
        return vendor;
      })();
      // Let a later call retry if the first load failed (e.g. transient fs error).
      this.vendorPromise.catch(() => {
        this.vendorPromise = null;
      });
    }
    return this.vendorPromise;
  }

  /** Loads the model eagerly so a missing/corrupt model fails at startup instead of per image. */
  async warmup(): Promise<void> {
    await this.vendor();
  }

  async detect(image: Buffer): Promise<FaceDetectionResult> {
    const vendor = await this.vendor();

    const { data, info } = await sharp(image)
      .rotate()
      .resize({ width: this.inferenceWidth, withoutEnlargement: true })
      .removeAlpha()
      .toColourspace('srgb')
      .raw()
      .toBuffer({ resolveWithObject: true });

    if (info.channels !== 3) {
      throw new Error(`Face detector expected RGB pixels, received ${info.channels} channel(s)`);
    }

    const tensor = vendor.tf.tensor3d(
      new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      [info.height, info.width, 3],
      'int32',
    );

    try {
      const detections = await vendor.detectAllFaces(
        tensor,
        new vendor.TinyFaceDetectorOptions({
          inputSize: this.inputSize,
          scoreThreshold: this.scoreThreshold,
        }),
      );

      const imageArea = info.width * info.height;
      let largestFaceArea = 0;
      for (const detection of detections) {
        largestFaceArea = Math.max(largestFaceArea, detection.box.width * detection.box.height);
      }

      return {
        faceCount: detections.length,
        largestFaceAreaRatio: imageArea > 0 ? largestFaceArea / imageArea : 0,
      };
    } finally {
      tensor.dispose();
    }
  }
}
