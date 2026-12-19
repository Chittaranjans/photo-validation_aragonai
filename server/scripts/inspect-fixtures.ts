import fs from 'node:fs';
import path from 'node:path';
import { detectMimeType } from '../src/validators/magicBytes.js';
import { convertHeicToJpeg } from '../src/validators/heic.js';
import { readOrientedDimensions } from '../src/validators/dimensions.js';
import { measureLaplacianVariance } from '../src/validators/blur.js';
import { computeDHash, hammingDistance } from '../src/validators/dhash.js';
import { TfjsFaceDetector } from '../src/validators/face/tfjsFaceDetector.js';

const dir = path.resolve('tests/fixtures');
const detector = new TfjsFaceDetector({ modelDir: path.resolve('models/tiny_face_detector') });
let singleHash = '';
for (const file of fs.readdirSync(dir).sort()) {
  const buf = fs.readFileSync(path.join(dir, file));
  const mime = detectMimeType(buf);
  let working = buf; let note = '';
  if (mime === 'image/heic') {
    const t = Date.now();
    try { working = await convertHeicToJpeg(buf); note = ` heic→jpeg ${working.length}B in ${Date.now()-t}ms`; } catch (e) { console.log(file, 'HEIC CONVERT FAILED', e); continue; }
  }
  const dims = mime ? await readOrientedDimensions(working) : null;
  let blur = '-', hash = '-', faces = '-';
  if (dims && dims.width >= 3 && dims.height >= 3) {
    try {
      blur = (await measureLaplacianVariance(working, 500)).toFixed(1);
      hash = await computeDHash(working);
      if (file === 'single-face.jpg') singleHash = hash;
      const f = await detector.detect(working);
      faces = `${f.faceCount} / ${(f.largestFaceAreaRatio*100).toFixed(2)}%`;
    } catch (e) { faces = 'ERR ' + (e as Error).message; }
  }
  console.log(file.padEnd(22), (mime ?? 'null').padEnd(11), `${buf.length}B`.padEnd(9), dims ? `${dims.width}x${dims.height}`.padEnd(10) : '-'.padEnd(10), 'blur', String(blur).padEnd(8), 'faces', String(faces).padEnd(16), 'dHash', hash, note);
}
console.log('copy hamming vs single:', singleHash ? hammingDistance(singleHash, await computeDHash(fs.readFileSync(path.join(dir, 'single-face-copy.jpg')))) : 'n/a');
