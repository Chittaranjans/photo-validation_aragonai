/**
 * Regenerates image fixtures under tests/fixtures from the sample photos
 * shipped with @vladmandic/face-api (MIT) plus sharp.
 *
 *   node scripts/make-test-fixtures.mjs
 *
 * tests/fixtures/sample.heic is fetched separately (libheif example file).
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const demoDir = path.join(root, 'node_modules/@vladmandic/face-api/demo');
const outDir = path.join(root, 'tests/fixtures');
fs.mkdirSync(outDir, { recursive: true });

const faceapi = require(path.join(root, 'vendor/face-api.node.cjs'));

async function detectAll(buffer, width) {
  const { data, info } = await sharp(buffer).removeAlpha().toColourspace('srgb').resize({ width }).raw().toBuffer({ resolveWithObject: true });
  const tensor = faceapi.tf.tensor3d(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), [info.height, info.width, 3], 'int32');
  try {
    return { detections: await faceapi.detectAllFaces(tensor, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.4 })), info };
  } finally {
    tensor.dispose();
  }
}

async function main() {
  await faceapi.nets.tinyFaceDetector.loadFromDisk(path.join(root, 'models/tiny_face_detector'));

  // 1. Tight native-resolution crop around a single face (sample2.jpg), 800×800.
  const sample2 = fs.readFileSync(path.join(demoDir, 'sample2.jpg'));
  const { detections, info } = await detectAll(sample2, 960);
  const scale = 1920 / info.width;
  const face = detections.map((d) => ({ x: d.box._x * scale, y: d.box._y * scale, w: d.box._width * scale, h: d.box._height * scale })).sort((a, b) => b.x - a.x)[0];
  if (!face) throw new Error('No face found in sample2.jpg');
  const size = Math.round(face.w * 3.4);
  const left = Math.max(0, Math.min(1920 - size, Math.round(face.x + face.w / 2 - size / 2)));
  const top = Math.max(0, Math.min(1367 - size, Math.round(face.y + face.h / 2 - size / 2)));

  const singleFace = await sharp(sample2).extract({ left, top, width: size, height: size }).resize(800, 800).jpeg({ quality: 88 }).toBuffer();
  fs.writeFileSync(path.join(outDir, 'single-face.jpg'), singleFace);

  // 2. Re-encoded / slightly scaled copy → near-identical dHash (DUPLICATE).
  fs.writeFileSync(path.join(outDir, 'single-face-copy.jpg'), await sharp(singleFace).resize(760, 760).jpeg({ quality: 72 }).toBuffer());

  // 3. Group photo with several faces (MULTIPLE_FACES).
  fs.writeFileSync(path.join(outDir, 'group.jpg'), await sharp(path.join(demoDir, 'sample3.jpg')).resize({ width: 900 }).jpeg({ quality: 82 }).toBuffer());

  // 4. Sharp, detailed image with no face (NO_FACE).
  let seed = 42;
  const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const noise = Buffer.alloc(720 * 720 * 3);
  for (let i = 0; i < noise.length; i += 1) noise[i] = Math.floor(rand() * 256);
  fs.writeFileSync(
    path.join(outDir, 'no-face.jpg'),
    await sharp(noise, { raw: { width: 720, height: 720, channels: 3 } })
      .composite([{ input: Buffer.from('<svg width="720" height="720"><rect x="140" y="140" width="440" height="440" fill="#e2e8f0"/><circle cx="360" cy="360" r="150" fill="#6366f1"/><rect x="220" y="220" width="280" height="60" fill="#0f172a"/></svg>') }])
      .jpeg({ quality: 85 })
      .toBuffer(),
  );

  // 5. Heavily blurred portrait → low Laplacian variance (BLURRY).
  fs.writeFileSync(path.join(outDir, 'blurry.jpg'), await sharp(singleFace).blur(9).jpeg({ quality: 85 }).toBuffer());

  // 6. Below the 512px minimum (TOO_SMALL).
  fs.writeFileSync(path.join(outDir, 'small.jpg'), await sharp(singleFace).resize(400, 400).jpeg({ quality: 85 }).toBuffer());

  // 7. Real face but tiny in frame → FACE_TOO_SMALL (< 4% of image area).
  const softNoise = Buffer.alloc(540 * 540 * 3);
  for (let i = 0; i < softNoise.length; i += 1) softNoise[i] = Math.floor(rand() * 256);
  const canvas = await sharp(softNoise, { raw: { width: 540, height: 540, channels: 3 } }).blur(0.8).resize(1000, 1000, { kernel: 'cubic' }).png().toBuffer();
  const faceCrop = await sharp(singleFace).extract({ left: 310, top: 90, width: 360, height: 360 }).resize(400, 400).jpeg({ quality: 90 }).toBuffer();
  const tinyFace = await sharp(faceCrop).resize(210, 210).jpeg({ quality: 90 }).toBuffer();
  fs.writeFileSync(
    path.join(outDir, 'face-too-small.jpg'),
    await sharp(canvas).composite([{ input: tinyFace, left: 395, top: 395 }]).jpeg({ quality: 86 }).toBuffer(),
  );

  // 8. Under 10 KB → TOO_SMALL (file size branch).
  fs.writeFileSync(path.join(outDir, 'tiny.png'), await sharp({ create: { width: 64, height: 64, channels: 3, background: '#94a3b8' } }).png().toBuffer());

  // 9. Plain text disguised with a .jpg name → INVALID_FORMAT.
  fs.writeFileSync(path.join(outDir, 'not-an-image.jpg'), 'this is definitely not a jpeg\n'.repeat(400));

  // 10. 1×1 GIF → INVALID_FORMAT.
  fs.writeFileSync(path.join(outDir, 'pixel.gif'), Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'));

  for (const file of fs.readdirSync(outDir).sort()) {
    const full = path.join(outDir, file);
    console.log(file.padEnd(24), `${(fs.statSync(full).size / 1024).toFixed(1)} KB`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
