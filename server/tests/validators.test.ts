import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import { sanitizeFilename } from '../src/lib/filename.js';
import { measureLaplacianVariance } from '../src/validators/blur.js';
import { computeDHash, hammingDistance } from '../src/validators/dhash.js';
import { readOrientedDimensions } from '../src/validators/dimensions.js';
import { detectMimeType } from '../src/validators/magicBytes.js';
import { extensionForMime } from '../src/validators/types.js';
import { fixture } from './helpers.js';

function ftypBox(majorBrand: string, compatibleBrands: string[]): Buffer {
  const size = 16 + compatibleBrands.length * 4;
  const buffer = Buffer.alloc(size);
  buffer.writeUInt32BE(size, 0);
  buffer.write('ftyp', 4, 'latin1');
  buffer.write(majorBrand, 8, 'latin1');
  buffer.writeUInt32BE(0, 12);
  compatibleBrands.forEach((brand, index) => buffer.write(brand, 16 + index * 4, 'latin1'));
  return buffer;
}

describe('detectMimeType (magic bytes)', () => {
  it('detects JPEG, PNG and HEIC fixtures regardless of filename', () => {
    assert.equal(detectMimeType(fixture('single-face.jpg')), 'image/jpeg');
    assert.equal(detectMimeType(fixture('tiny.png')), 'image/png');
    assert.equal(detectMimeType(fixture('sample.heic')), 'image/heic');
  });

  it('detects HEIC brands and HEIF containers with a HEIC-compatible brand', () => {
    assert.equal(detectMimeType(ftypBox('heic', [])), 'image/heic');
    assert.equal(detectMimeType(ftypBox('heix', [])), 'image/heic');
    assert.equal(detectMimeType(ftypBox('mif1', ['mif1', 'heic'])), 'image/heic');
    assert.equal(detectMimeType(ftypBox('msf1', ['hevc'])), 'image/heic');
  });

  it('rejects AVIF, GIF, WebP, PDF, plain text and truncated buffers', () => {
    assert.equal(detectMimeType(ftypBox('avif', ['avif', 'mif1'])), null);
    assert.equal(detectMimeType(ftypBox('mif1', ['mif1', 'avif'])), null);
    assert.equal(detectMimeType(fixture('pixel.gif')), null);
    assert.equal(detectMimeType(Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ')), null);
    assert.equal(detectMimeType(Buffer.from('%PDF-1.7\n')), null);
    assert.equal(detectMimeType(fixture('not-an-image.jpg')), null);
    assert.equal(detectMimeType(Buffer.from([0xff, 0xd8])), null);
    assert.equal(detectMimeType(Buffer.alloc(0)), null);
    assert.equal(detectMimeType(Buffer.from('0000ftypheic')), null); // declared box size exceeds buffer
  });

  it('maps only known MIME types to extensions (unknown → .bin)', () => {
    assert.equal(extensionForMime('image/jpeg'), '.jpg');
    assert.equal(extensionForMime('image/png'), '.png');
    assert.equal(extensionForMime('image/heic'), '.heic');
    assert.equal(extensionForMime(null), '.bin');
    assert.equal(extensionForMime('text/html'), '.bin');
  });
});

describe('dHash + Hamming distance', () => {
  it('produces a 64-bit hex hash that is stable across encodings', async () => {
    const jpegHash = await computeDHash(fixture('single-face.jpg'));
    const pngCopy = await sharp(fixture('single-face.jpg')).png().toBuffer();
    const pngHash = await computeDHash(pngCopy);
    assert.match(jpegHash, /^[0-9a-f]{16}$/);
    // JPEG → PNG round-trips can shift a pixel value by one, flipping at most a couple of bits.
    assert.ok(hammingDistance(jpegHash, pngHash) <= 2);
  });

  it('treats a recompressed, slightly resized copy as a near-duplicate', async () => {
    const original = await computeDHash(fixture('single-face.jpg'));
    const copy = await computeDHash(fixture('single-face-copy.jpg'));
    const other = await computeDHash(fixture('no-face.jpg'));
    assert.ok(hammingDistance(original, copy) <= 10, 'copy should be within duplicate threshold');
    assert.ok(hammingDistance(original, other) > 10, 'unrelated image should be far away');
  });

  it('computes Hamming distance on 64-bit values', () => {
    assert.equal(hammingDistance('0000000000000000', '0000000000000000'), 0);
    assert.equal(hammingDistance('0000000000000000', 'ffffffffffffffff'), 64);
    assert.equal(hammingDistance('0000000000000001', '0000000000000002'), 2);
    assert.equal(hammingDistance('8000000000000000', '0000000000000000'), 1);
  });

  it('rejects malformed hashes', () => {
    assert.throws(() => hammingDistance('xyz', '0000000000000000'));
    assert.throws(() => hammingDistance('ABCDEF0000000000', '0000000000000000'));
  });
});

describe('blur detection (Laplacian variance)', () => {
  it('scores a detailed image far above a heavily blurred one', async () => {
    const sharpNoise = await sharp(fixture('no-face.jpg')).png().toBuffer();
    const blurredNoise = await sharp(sharpNoise).blur(12).png().toBuffer();
    const sharpScore = await measureLaplacianVariance(sharpNoise, 500);
    const blurredScore = await measureLaplacianVariance(blurredNoise, 500);
    assert.ok(sharpScore > 100, `expected sharp score > 100, got ${sharpScore}`);
    assert.ok(blurredScore < 100, `expected blurred score < 100, got ${blurredScore}`);
  });

  it('handles RGBA PNG input (extra alpha channel ignored)', async () => {
    const rgba = await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 120, g: 120, b: 120, alpha: 1 } } }).png().toBuffer();
    const score = await measureLaplacianVariance(rgba, 500);
    assert.equal(score, 0); // flat image → zero variance
  });
});

describe('readOrientedDimensions', () => {
  it('reads fixture dimensions and returns null for undecodable bytes', async () => {
    assert.deepEqual(await readOrientedDimensions(fixture('single-face.jpg')), { width: 800, height: 800 });
    assert.deepEqual(await readOrientedDimensions(fixture('small.jpg')), { width: 400, height: 400 });
    assert.equal(await readOrientedDimensions(Buffer.from('not an image')), null);
  });

  it('swaps dimensions for EXIF-rotated JPEGs', async () => {
    const rotated = await sharp({ create: { width: 600, height: 520, channels: 3, background: '#64748b' } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    assert.deepEqual(await readOrientedDimensions(rotated), { width: 520, height: 600 });
  });
});

describe('sanitizeFilename', () => {
  it('strips directories, control characters and reserved symbols', () => {
    assert.equal(sanitizeFilename('../../etc/passwd'), 'passwd');
    assert.equal(sanitizeFilename('C:\\Users\\me\\My Photo!.JPG'), 'My Photo!.JPG');
    assert.equal(sanitizeFilename('a\u0000b\u001fc<>:"|?*.jpg'), 'abc.jpg');
    assert.equal(sanitizeFilename('   spaced   name.png  '), 'spaced name.png');
    assert.equal(sanitizeFilename('...'), 'image');
    assert.equal(sanitizeFilename(''), 'image');
    assert.equal(sanitizeFilename(undefined), 'image');
    assert.equal(sanitizeFilename('x'.repeat(300)).length, 120);
  });
});
