/** Result of running face analysis on an image. */
export interface FaceDetectionResult {
  faceCount: number;
  /**
   * Area of the largest detected face's bounding box as a fraction of the
   * total image area (0..1). Resolution-independent.
   */
  largestFaceAreaRatio: number;
}

/**
 * Face-analysis boundary. The validation pipeline depends only on this
 * interface, so the detector can be swapped (or stubbed in tests) freely.
 */
export interface FaceDetector {
  readonly name: string;
  detect(image: Buffer): Promise<FaceDetectionResult>;
}
