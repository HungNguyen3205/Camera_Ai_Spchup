import type { AnalyzeRequest } from '../shared/schema';
export function jpegSize(b: Uint8Array) {
  if (b[0] !== 255 || b[1] !== 216 || b[2] !== 255) throw new Error('Invalid JPEG');
  const sof = new Set([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207]);
  let p = 2;
  while (p + 1 < b.length) {
    if (b[p] !== 255) throw new Error('Invalid marker');
    while (b[p] === 255) p++;
    const marker = b[p++];
    if (marker === 218 || marker === 217) break;
    if (marker === 1 || (marker >= 208 && marker <= 215)) continue;
    const len = (b[p] << 8) | b[p + 1];
    if (len < 2 || p + len > b.length) throw new Error('Invalid segment');
    if (sof.has(marker)) {
      if (len < 8) throw new Error('Invalid frame');
      return { height: (b[p + 3] << 8) | b[p + 4], width: (b[p + 5] << 8) | b[p + 6] };
    }
    p += len;
  }
  throw new Error('Missing dimensions');
}
export function validImage(r: AnalyzeRequest) {
  try {
    const b = Buffer.from(r.imageBase64, 'base64');
    if (b.length > 1048576 || b.toString('base64') !== r.imageBase64) return false;
    const s = jpegSize(b);
    return s.width === r.width && s.height === r.height;
  } catch {
    return false;
  }
}
