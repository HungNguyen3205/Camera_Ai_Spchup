let screenRatio = typeof window === 'undefined' ? 9 / 16 : window.innerWidth / window.innerHeight;
export function setScreenRatio(width: number, height: number) {
  if (width > 0 && height > 0) screenRatio = width / height;
}
export const ratios = {
  get full() {
    return screenRatio;
  },
  '3:4': 3 / 4,
  '4:3': 4 / 3,
  '9:16': 9 / 16,
  '1:1': 1,
} as const;
export const ratioLabels: Record<keyof typeof ratios, string> = {
  full: 'Toàn màn hình',
  '3:4': '3:4',
  '4:3': '4:3',
  '9:16': '9:16',
  '1:1': '1:1',
};
export type Ratio = keyof typeof ratios;
export function cropRect(w: number, h: number, r: number) {
  if (w <= 0 || h <= 0 || r <= 0) throw new Error('Ảnh chưa sẵn sàng.');
  if (w / h > r) {
    const sw = h * r;
    return { sx: (w - sw) / 2, sy: 0, sw, sh: h };
  }
  const sh = w / r;
  return { sx: 0, sy: (h - sh) / 2, sw: w, sh };
}
export function outputSize(w: number, h: number, max: number) {
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}
export function createId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
