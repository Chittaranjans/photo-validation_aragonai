import { MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_MB } from './constants';

export type ClientImageKind = 'jpeg' | 'png' | 'heic';

export type ClientValidationResult =
  | { ok: true; kind: ClientImageKind }
  | { ok: false; reason: string };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs']);
const HEIF_GENERIC_BRANDS = new Set(['mif1', 'msf1']);

function ascii(bytes: Uint8Array, start: number, end: number): string {
  let text = '';
  for (let index = start; index < end && index < bytes.length; index += 1) {
    text += String.fromCharCode(bytes[index] ?? 0);
  }
  return text;
}

export function sniffImageKind(head: Uint8Array): ClientImageKind | null {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpeg';
  if (head.length >= 8 && PNG_SIGNATURE.every((byte, index) => head[index] === byte)) return 'png';
  if (head.length >= 16 && ascii(head, 4, 8) === 'ftyp') {
    const majorBrand = ascii(head, 8, 12);
    if (HEIC_BRANDS.has(majorBrand)) return 'heic';
    if (HEIF_GENERIC_BRANDS.has(majorBrand)) {
      const declaredSize =
        (((head[0] ?? 0) << 24) | ((head[1] ?? 0) << 16) | ((head[2] ?? 0) << 8) | (head[3] ?? 0)) >>> 0;
      const boxEnd = Math.min(head.length, declaredSize >= 16 ? declaredSize : head.length, 256);
      for (let offset = 16; offset + 4 <= boxEnd; offset += 4) {
        if (HEIC_BRANDS.has(ascii(head, offset, offset + 4))) return 'heic';
      }
    }
  }
  return null;
}

export async function validateClientFile(file: File): Promise<ClientValidationResult> {
  if (file.size === 0) return { ok: false, reason: 'The file is empty (0 bytes).' };
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return { ok: false, reason: `Larger than the ${MAX_FILE_SIZE_MB} MB limit.` };
  }
  let head: Uint8Array;
  try {
    head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  } catch {
    return { ok: false, reason: 'The file could not be read. Try selecting it again.' };
  }
  const kind = sniffImageKind(head);
  if (!kind) return { ok: false, reason: 'Unsupported file type. Use a JPG, PNG, or HEIC image.' };
  return { ok: true, kind };
}
