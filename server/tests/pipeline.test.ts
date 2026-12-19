import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ImageDeletedError } from '../src/lib/errors.js';
import { computeDHash } from '../src/validators/dhash.js';
import { detectMimeType } from '../src/validators/magicBytes.js';
import { createPipelineState, runValidationPipeline, type PipelineDeps } from '../src/validators/pipeline.js';
import { fixture, MemoryStorage, StubFaceDetector, testThresholds } from './helpers.js';

const UPLOAD_ID = 'upload_test';

function setup(buffer: Buffer, overrides: Partial<PipelineDeps> = {}) {
  const storage = new MemoryStorage();
  const key = `${UPLOAD_ID}/original.bin`;
  storage.objects.set(key, buffer);
  const faceDetector = new StubFaceDetector();
  const converted: Array<{ storageKey: string; url: string }> = [];
  const deps: PipelineDeps = {
    storage,
    faceDetector,
    thresholds: testThresholds,
    getAcceptedHashes: async () => [],
    onConverted: async (info) => {
      converted.push(info);
      return true;
    },
    ...overrides,
  };
  const state = createPipelineState({
    imageId: 'image_test',
    uploadId: UPLOAD_ID,
    storageKey: key,
    url: storage.getUrl(key),
    buffer,
  });
  return { storage, faceDetector, converted, deps, state, key };
}

describe('validation pipeline', () => {
  it('accepts a sharp single-face JPEG and records all metrics', async () => {
    const { deps, state, faceDetector } = setup(fixture('single-face.jpg'));
    const outcome = await runValidationPipeline(state, deps);

    assert.deepEqual(outcome, { passed: true });
    assert.equal(state.detectedMimeType, 'image/jpeg');
    assert.equal(state.width, 800);
    assert.equal(state.height, 800);
    assert.match(state.perceptualHash ?? '', /^[0-9a-f]{16}$/);
    assert.ok((state.metrics.blurScore ?? 0) > 100);
    assert.equal(state.metrics.faceCount, 1);
    assert.equal(state.metrics.faceAreaRatio, 0.2);
    assert.equal(state.metrics.hammingDistance, undefined);
    assert.equal(faceDetector.calls.length, 1);
    assert.equal(state.converted, false);
  });

  it('rejects non-JPEG/PNG/HEIC bytes before any expensive work', async () => {
    let hashLookupCalled = false;
    const { deps, state, faceDetector, converted } = setup(fixture('not-an-image.jpg'), {
      getAcceptedHashes: async () => {
        hashLookupCalled = true;
        return [];
      },
    });
    const outcome = await runValidationPipeline(state, deps);

    assert.equal(outcome.passed, false);
    assert.equal(!outcome.passed && outcome.code, 'INVALID_FORMAT');
    assert.equal(state.detectedMimeType, null);
    assert.equal(faceDetector.calls.length, 0);
    assert.equal(hashLookupCalled, false);
    assert.equal(converted.length, 0);
  });

  it('rejects files smaller than the minimum byte size', async () => {
    const { deps, state, faceDetector } = setup(fixture('tiny.png'));
    const outcome = await runValidationPipeline(state, deps);

    assert.equal(!outcome.passed && outcome.code, 'TOO_SMALL');
    assert.match(!outcome.passed ? outcome.reason : '', /File is too small/);
    assert.equal(faceDetector.calls.length, 0);
  });

  it('rejects images below the minimum resolution and keeps measured dimensions', async () => {
    const { deps, state, faceDetector } = setup(fixture('small.jpg'));
    const outcome = await runValidationPipeline(state, deps);

    assert.equal(!outcome.passed && outcome.code, 'TOO_SMALL');
    assert.match(!outcome.passed ? outcome.reason : '', /400×400/);
    assert.equal(state.width, 400);
    assert.equal(faceDetector.calls.length, 0);
  });

  it('rejects blurry images with a blur score below the threshold', async () => {
    const { deps, state, faceDetector } = setup(fixture('blurry.jpg'));
    const outcome = await runValidationPipeline(state, deps);

    assert.equal(!outcome.passed && outcome.code, 'BLURRY');
    assert.ok((state.metrics.blurScore ?? Infinity) < 100);
    assert.equal(state.perceptualHash, undefined);
    assert.equal(faceDetector.calls.length, 0);
  });

  it('respects a configurable blur threshold', async () => {
    const { deps, state } = setup(fixture('single-face.jpg'), {
      thresholds: { ...testThresholds, blurThreshold: 5000 },
    });
    const outcome = await runValidationPipeline(state, deps);
    assert.equal(!outcome.passed && outcome.code, 'BLURRY');
  });

  it('rejects duplicates of already accepted images before face detection', async () => {
    const duplicateHash = await computeDHash(fixture('single-face.jpg'));
    const { deps, state, faceDetector } = setup(fixture('single-face-copy.jpg'), {
      getAcceptedHashes: async () => ['0000000000000000', duplicateHash],
    });
    const outcome = await runValidationPipeline(state, deps);

    assert.equal(!outcome.passed && outcome.code, 'DUPLICATE');
    assert.equal(state.metrics.hammingDistance, 0);
    assert.equal(faceDetector.calls.length, 0);
  });

  it('records the closest Hamming distance and passes when no accepted image is close', async () => {
    const { deps, state } = setup(fixture('single-face.jpg'), {
      getAcceptedHashes: async () => ['0000000000000000'],
    });
    const outcome = await runValidationPipeline(state, deps);

    assert.deepEqual(outcome, { passed: true });
    assert.ok((state.metrics.hammingDistance ?? 0) > 10);
  });

  it('rejects images with no face', async () => {
    const { deps, state } = setup(fixture('no-face.jpg'), {
      faceDetector: new StubFaceDetector({ faceCount: 0, largestFaceAreaRatio: 0 }),
    });
    const outcome = await runValidationPipeline(state, deps);
    assert.equal(!outcome.passed && outcome.code, 'NO_FACE');
    assert.equal(state.metrics.faceCount, 0);
  });

  it('rejects images with multiple faces', async () => {
    const { deps, state } = setup(fixture('group.jpg'), {
      faceDetector: new StubFaceDetector({ faceCount: 3, largestFaceAreaRatio: 0.12 }),
    });
    const outcome = await runValidationPipeline(state, deps);
    assert.equal(!outcome.passed && outcome.code, 'MULTIPLE_FACES');
    assert.match(!outcome.passed ? outcome.reason : '', /3 faces/);
    assert.equal(state.metrics.faceCount, 3);
  });

  it('rejects single faces smaller than 4% of the image area but accepts the boundary', async () => {
    const tooSmall = setup(fixture('face-too-small.jpg'), {
      faceDetector: new StubFaceDetector({ faceCount: 1, largestFaceAreaRatio: 0.0159 }),
    });
    const rejected = await runValidationPipeline(tooSmall.state, tooSmall.deps);
    assert.equal(!rejected.passed && rejected.code, 'FACE_TOO_SMALL');

    const boundary = setup(fixture('single-face.jpg'), {
      faceDetector: new StubFaceDetector({ faceCount: 1, largestFaceAreaRatio: 0.04 }),
    });
    assert.deepEqual(await runValidationPipeline(boundary.state, boundary.deps), { passed: true });
  });

  it('converts HEIC to JPEG, persists the new location, removes the original and continues validation', async () => {
    const { deps, state, storage, faceDetector, converted, key } = setup(fixture('sample.heic'));
    const outcome = await runValidationPipeline(state, deps);

    // With a stub detector that reports one face, the converted photo passes every rule.
    assert.deepEqual(outcome, { passed: true });

    assert.equal(state.converted, true);
    assert.equal(state.detectedMimeType, 'image/heic');
    assert.match(state.storageKey, new RegExp(`^${UPLOAD_ID}/[A-Za-z0-9_-]+\\.jpg$`));
    assert.equal(state.url, `memory://bucket/${state.storageKey}`);

    assert.equal(converted.length, 1);
    assert.deepEqual(converted[0], { storageKey: state.storageKey, url: state.url });

    const jpeg = storage.objects.get(state.storageKey);
    assert.ok(jpeg, 'converted JPEG should be stored');
    assert.equal(detectMimeType(jpeg), 'image/jpeg');
    assert.equal(storage.objects.has(key), false, 'original HEIC should be removed');
    assert.equal(faceDetector.calls.length, 1, 'face detection runs on the converted JPEG');

    assert.equal(state.width, 1280);
    assert.equal(state.height, 854);
    assert.ok((state.metrics.blurScore ?? 0) > 100);
    assert.equal(state.metrics.faceCount, 1);
  });

  it('propagates ImageDeletedError and cleans up the converted blob when the row disappears', async () => {
    const { deps, state, storage, key } = setup(fixture('sample.heic'), {
      onConverted: async () => false,
    });
    await assert.rejects(() => runValidationPipeline(state, deps), ImageDeletedError);

    assert.equal([...storage.objects.keys()].join(','), key, 'only the untouched original should remain');
  });

  it('treats undecodable HEIC bytes as INVALID_FORMAT', async () => {
    const brokenHeic = Buffer.concat([fixture('sample.heic').subarray(0, 64), Buffer.alloc(16 * 1024, 0xab)]);
    const { deps, state, converted, faceDetector } = setup(brokenHeic);
    const outcome = await runValidationPipeline(state, deps);

    assert.equal(!outcome.passed && outcome.code, 'INVALID_FORMAT');
    assert.match(!outcome.passed ? outcome.reason : '', /HEIC file could not be decoded/);
    assert.equal(converted.length, 0);
    assert.equal(faceDetector.calls.length, 0);
  });
});
