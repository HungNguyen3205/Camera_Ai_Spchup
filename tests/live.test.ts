import { describe, expect, it } from 'vitest';
import { frameDistance, inspectPixels, LiveBudget } from '../src/lib/live';
import { analysisSchema } from '../shared/schema';
import { compositionIds } from '../shared/compositions';
function pixels(w: number, h: number, value: (x: number, y: number) => number) {
  const p = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4,
        n = value(x, y);
      p[i] = p[i + 1] = p[i + 2] = n;
      p[i + 3] = 255;
    }
  return p;
}
describe('Gợi ý trực tiếp và hạn mức', () => {
  it('không nhận cảnh từ ảnh đen, trắng hoặc không có chi tiết', () => {
    for (const value of [0, 128, 255]) {
      const r = inspectPixels(
        pixels(32, 24, () => value),
        32,
        24,
      );
      expect(r.usable).toBe(false);
    }
  });
  it('nhận xu hướng cạnh chéo, không gán nhãn người/đồ vật', () => {
    const r = inspectPixels(
      pixels(64, 64, (x, y) => (x + y > 64 ? 230 : 30)),
      64,
      64,
    );
    expect(r.usable).toBe(true);
    expect(r.suggested).toBe('diagonal');
    expect(r.reason).toContain('cạnh tương phản');
  });
  it('phát hiện thay đổi khung và không sửa mẫu trước đó', () => {
    const a = inspectPixels(
      pixels(32, 24, (x) => (x < 16 ? 20 : 240)),
      32,
      24,
    );
    const before = a.signature.slice();
    const b = inspectPixels(
      pixels(32, 24, (x) => (x < 16 ? 240 : 20)),
      32,
      24,
      a.signature,
    );
    expect(b.motion).toBeGreaterThan(0.8);
    expect(a.signature).toEqual(before);
    expect(frameDistance(before, before)).toBe(0);
  });
  it('không gọi nhanh hơn 12s, kể cả health cấp khoảng nhỏ hơn', () => {
    const b = new LiveBudget();
    b.begin(1000, 100);
    expect(b.canSend(12999)).toBe(false);
    expect(b.canSend(13000)).toBe(true);
    b.begin(13000, 61000);
    expect(b.canSend(73999)).toBe(false);
  });
  it('nghỉ ít nhất 65s khi quota lỗi, tăng backoff và dừng khi key/model lỗi', () => {
    const b = new LiveBudget();
    b.begin(0, 12000);
    b.fail(1000, 'AI_QUOTA');
    expect(b.canSend(65999)).toBe(false);
    expect(b.canSend(66000)).toBe(true);
    b.fail(67000, 'NETWORK_ERROR');
    expect(b.nextAt).toBe(97000);
    b.success();
    expect(b.failures).toBe(0);
    b.fail(100000, 'AI_UNAVAILABLE');
    expect(b.canSend(10000000)).toBe(false);
  });
  it('tôn trọng Retry-After dài hơn mặc định', () => {
    const b = new LiveBudget();
    b.fail(0, 'RATE_LIMIT', 120000);
    expect(b.nextAt).toBe(120000);
  });
  it('schema nhận đủ 12 bố cục, không nhận tên bịa hoặc tọa độ ở ảnh chưa rõ', () => {
    const base = {
      status: 'ok',
      sceneMatch: true,
      assessment: 'good',
      summary: 'Khung rõ.',
      primaryTip: {
        actor: 'photographer',
        action: 'hold',
        instruction: 'Giữ máy.',
        reason: 'Cảnh rõ.',
      },
      overlay: null,
      extraTips: [],
    };
    expect(compositionIds).toHaveLength(12);
    for (const kind of compositionIds)
      expect(
        analysisSchema.safeParse({
          ...base,
          composition: { kind, reason: 'Có đường nét phù hợp.', alternatives: [] },
        }).success,
      ).toBe(true);
    expect(
      analysisSchema.safeParse({
        ...base,
        composition: { kind: 'fake_tracking', reason: 'test', alternatives: [] },
      }).success,
    ).toBe(false);
    expect(
      analysisSchema.safeParse({
        ...base,
        status: 'needs_input',
        assessment: 'unclear',
        primaryTip: null,
        composition: { kind: 'thirds', reason: 'test', alternatives: [] },
      }).success,
    ).toBe(false);
  });
});
