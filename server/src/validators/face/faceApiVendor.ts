import { createRequire } from 'node:module';

/** Minimal surface of @vladmandic/face-api that we rely on. */
export interface FaceApiVendor {
  nets: {
    tinyFaceDetector: {
      loadFromDisk(modelDir: string): Promise<void>;
    };
  };
  TinyFaceDetectorOptions: new (options: { inputSize?: number; scoreThreshold?: number }) => unknown;
  detectAllFaces(
    input: unknown,
    options: unknown,
  ): Promise<Array<{ box: { width: number; height: number }; score: number }>>;
  tf: {
    tensor3d(values: Uint8Array, shape: [number, number, number], dtype: 'int32'): { dispose(): void };
  };
}

let cached: FaceApiVendor | null = null;

/**
 * Loads the vendored, pure-JavaScript face-api build.
 *
 * `vendor/face-api.node.cjs` is produced by `npm run build:face` (esbuild) from
 * @vladmandic/face-api's tfjs-agnostic bundle plus the pure-JS
 * `@tensorflow/tfjs` CPU build. This deliberately avoids `@tensorflow/tfjs-node`
 * so there is no native C++ toolchain / prebuilt binary dependency.
 */
export function loadFaceApiVendor(): FaceApiVendor {
  if (!cached) {
    const require = createRequire(import.meta.url);
    cached = require('../../../vendor/face-api.node.cjs') as FaceApiVendor;
  }
  return cached;
}
