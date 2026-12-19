import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StorageProvider } from '../src/storage/types.js';
import type { FaceDetector, FaceDetectionResult } from '../src/validators/face/types.js';
import type { ValidationThresholds } from '../src/validators/types.js';

const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

export function fixture(name: string): Buffer {
  return fs.readFileSync(path.join(fixturesDir, name));
}

/** In-memory StorageProvider for unit tests. */
export class MemoryStorage implements StorageProvider {
  readonly kind = 'local' as const;
  readonly objects = new Map<string, Buffer>();

  async upload(key: string, data: Buffer): Promise<void> {
    this.objects.set(key, Buffer.from(data));
  }

  async download(key: string): Promise<Buffer> {
    const data = this.objects.get(key);
    if (!data) throw new Error(`MemoryStorage: no object at "${key}"`);
    return data;
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }

  getUrl(key: string): string {
    return `memory://bucket/${key}`;
  }
}

/** Programmable FaceDetector stub that records calls. */
export class StubFaceDetector implements FaceDetector {
  readonly name = 'stub-face-detector';
  readonly calls: Buffer[] = [];

  constructor(private readonly result: FaceDetectionResult = { faceCount: 1, largestFaceAreaRatio: 0.2 }) {}

  async detect(image: Buffer): Promise<FaceDetectionResult> {
    this.calls.push(image);
    return this.result;
  }
}

export const testThresholds: ValidationThresholds = {
  minFileSizeBytes: 10 * 1024,
  minDimensionPx: 512,
  blurThreshold: 100,
  blurAnalysisWidth: 500,
  duplicateHammingThreshold: 10,
  minFaceAreaRatio: 0.04,
};
