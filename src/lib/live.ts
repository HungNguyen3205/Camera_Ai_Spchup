import type { CompositionId } from '../../shared/compositions';

export type LiveSample = {
  signature: Uint8Array;
  brightness: number;
  contrast: number;
  motion: number;
  suggested: CompositionId;
  reason: string;
  instruction: string;
  usable: boolean;
};
export function frameDistance(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length || !a.length) return 1;
  let total = 0;
  for (let i = 0; i < a.length; i++) total += Math.abs(a[i] - b[i]);
  return total / (a.length * 255);
}
/** Small luminance/edge scan, not a semantic object or person detector. */
export function inspectPixels(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  previous?: Uint8Array,
): LiveSample {
  const gray = new Uint8Array(w * h);
  let sum = 0,
    square = 0;
  for (let i = 0; i < gray.length; i++) {
    const n = Math.round(
      0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2],
    );
    gray[i] = n;
    sum += n;
    square += n * n;
  }
  const brightness = sum / gray.length / 255;
  const contrast = Math.sqrt(Math.max(0, square / gray.length - (sum / gray.length) ** 2)) / 255;
  let energy = 0,
    diagonal = 0,
    borderEnergy = 0,
    borderN = 0,
    innerEnergy = 0,
    innerN = 0;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x,
        dx = gray[i + 1] - gray[i - 1],
        dy = gray[i + w] - gray[i - w];
      const e = Math.abs(dx) + Math.abs(dy);
      energy += dx * dx + dy * dy;
      diagonal += 2 * dx * dy;
      if (x < w * 0.16 || x > w * 0.84 || y < h * 0.16 || y > h * 0.84) {
        borderEnergy += e;
        borderN++;
      } else {
        innerEnergy += e;
        innerN++;
      }
    }
  const usable = brightness > 0.055 && brightness < 0.965 && contrast > 0.025;
  let suggested: CompositionId = 'thirds';
  let reason = 'Bắt đầu với 1/3 để thử cân điểm nhấn và khoảng trống.';
  if (usable && energy > 0 && Math.abs(diagonal / energy) > 0.34) {
    suggested = 'diagonal';
    reason = 'Các cạnh tương phản đang có xu hướng chéo; thử dùng đường chéo dẫn mắt.';
  } else if (
    usable &&
    borderEnergy / Math.max(1, borderN) > (1.8 * innerEnergy) / Math.max(1, innerN)
  ) {
    suggested = 'frame';
    reason = 'Chi tiết nổi ở viền ảnh; thử dùng chúng làm khung bao điểm nhấn.';
  }
  const motion = previous ? frameDistance(gray, previous) : 0;
  const instruction =
    brightness <= 0.055
      ? 'Khung hơi tối. Thử hướng máy về vùng sáng hơn.'
      : brightness >= 0.965
        ? 'Khung đang quá sáng. Thử đổi hướng tránh nguồn sáng trực tiếp.'
        : contrast <= 0.025
          ? 'Hướng máy về một cảnh có chi tiết để tìm bố cục.'
          : motion > 0.08
            ? 'Giữ máy một nhịp để bố cục rõ hơn.'
            : suggested === 'diagonal'
              ? 'Thử để đường nét chính chạy theo đường chéo.'
              : suggested === 'frame'
                ? 'Thử đặt điểm nhấn trong phần khung ở giữa.'
                : 'Thử đưa điểm nhấn gần một giao điểm 1/3.';
  return { signature: gray, brightness, contrast, motion, suggested, reason, instruction, usable };
}

/** Budget survives camera switches. Server rate limiting remains authoritative. */
export class LiveBudget {
  nextAt = 0;
  failures = 0;
  blocked = false;
  canSend(now: number) {
    return !this.blocked && now >= this.nextAt;
  }
  begin(now: number, interval: number) {
    this.nextAt = now + Math.max(12000, interval);
  }
  success() {
    this.failures = 0;
  }
  fail(now: number, code: string, retryAfterMs = 0) {
    this.failures++;
    if (['AI_NOT_CONFIGURED', 'AI_UNAVAILABLE'].includes(code)) this.blocked = true;
    const quota = ['RATE_LIMIT', 'AI_QUOTA'].includes(code);
    this.nextAt = Math.max(
      this.nextAt,
      now +
        Math.max(retryAfterMs, quota ? 65000 : Math.min(120000, 15000 * 2 ** (this.failures - 1))),
    );
  }
}
