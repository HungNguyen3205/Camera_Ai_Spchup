import { describe, expect, it } from 'vitest';
import { analyzeScene } from '../src/lib/scene';
import { inspectPixels } from '../src/lib/live';
import { placementFor, recommend, spiralPoints, type ComposeContext } from '../src/lib/compose';
import { adviseScene, type SightDetection } from '../src/lib/vision';
import { readLevel } from '../src/lib/level';

const W = 96,
  H = 128;
function image(fn: (x: number, y: number) => [number, number, number]) {
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const [r, g, b] = fn(x, y),
        i = (y * W + x) * 4;
      rgba[i] = r;
      rgba[i + 1] = g;
      rgba[i + 2] = b;
      rgba[i + 3] = 255;
    }
  return rgba;
}
const grayOf = (fn: (x: number, y: number) => number) => image((x, y) => {
  const v = fn(x, y);
  return [v, v, v];
});
// Deterministic texture so tests do not depend on Math.random.
const noise = (x: number, y: number) => ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) % 1;

describe('Đọc cấu trúc cảnh từ ảnh nhỏ', () => {
  it('nhận đường chân trời và biết trời ít chi tiết hơn mặt đất', () => {
    const s = inspectPixels(
      grayOf((x, y) => (y < H * 0.3 ? 200 : 60 + noise(x, y) * 90)),
      W,
      H,
    ).scene!;
    expect(s.horizon?.y).toBeCloseTo(0.3, 1);
    expect(s.calmSky).toBe(true);
  });
  it('nhận điểm hội tụ của các đường dẫn (chiều sâu)', () => {
    const vx = W * 0.5,
      vy = H * 0.4;
    const s = inspectPixels(
      grayOf((x, y) => {
        const a = Math.atan2(y - vy, x - vx);
        return Math.floor(((a + Math.PI) / (2 * Math.PI)) * 16) % 2 ? 220 : 40;
      }),
      W,
      H,
    ).scene!;
    expect(s.vanish).not.toBeNull();
    expect(s.vanish!.x).toBeCloseTo(0.5, 1);
    expect(Math.abs(s.vanish!.y - 0.4)).toBeLessThan(0.12);
  });
  it('không bịa điểm hội tụ trên cạnh chéo đơn lẻ', () => {
    const s = inspectPixels(grayOf((x, y) => (x + y > 100 ? 220 : 40)), W, H).scene!;
    expect(s.vanish).toBeNull();
    expect(s.diagonal?.dir).toBe(1);
  });
  it('tìm điểm nổi bật theo màu, không cần model nhận vật', () => {
    const s = inspectPixels(
      image((x, y) =>
        Math.hypot(x - W * 0.72, y - H * 0.3) < 9
          ? [220, 40, 40]
          : [70 + noise(x, y) * 20, 110 + noise(x, y) * 20, 70],
      ),
      W,
      H,
    ).scene!;
    expect(s.focus).not.toBeNull();
    expect(s.focus!.x).toBeCloseTo(0.72, 1);
    expect(s.focus!.y).toBeCloseTo(0.3, 1);
  });
  it('đo độ đối xứng trái/phải', () => {
    const sym = analyzeScene(
      new Uint8Array(W * H).map((_, i) => 40 + Math.abs((i % W) - W / 2) * 3),
      new Uint8ClampedArray(W * H * 4),
      W,
      H,
      0.2,
    );
    const asym = analyzeScene(
      new Uint8Array(W * H).map((_, i) => ((i % W) < W * 0.3 ? 220 : 40)),
      new Uint8ClampedArray(W * H * 4),
      W,
      H,
      0.2,
    );
    expect(sym.symmetry).toBeGreaterThan(0.8);
    expect(asym.symmetry).toBeLessThan(0.3);
  });
});

const ctx = (over: Partial<ComposeContext>): ComposeContext => ({
  scene: 'people',
  anchor: { x: 0.5, y: 0.4 },
  axis: 'both',
  people: 1,
  size: 0.2,
  look: 0,
  features: undefined,
  flipped: false,
  aspect: 3 / 4,
  ...over,
});

describe('Chọn bố cục theo cảnh, không chỉ 1/3', () => {
  it('nhóm 3 người gợi ý tam giác, 2 người gợi ý cân giữa', () => {
    expect(recommend(ctx({ people: 3 }))[0].kind).toBe('pyramid');
    expect(recommend(ctx({ people: 2 }))[0].kind).toBe('cross');
  });
  it('chừa khoảng trống phía trước mặt theo hướng mặt', () => {
    expect(placementFor('thirds', ctx({ look: 0.6 }))!.target.x).toBeCloseTo(1 / 3);
    expect(placementFor('thirds', ctx({ look: -0.6 }))!.target.x).toBeCloseTo(2 / 3);
  });
  it('cảnh có đường hội tụ ưu tiên đường tỏa, có đường chéo thì đường chéo', () => {
    const base = { focus: null, horizon: null, symmetry: 0, framed: false, calmSky: false, foreground: 1 };
    expect(
      recommend(ctx({ scene: 'objects', people: 0, features: { ...base, vanish: { x: 0.5, y: 0.4, strength: 0.5 }, diagonal: null } }))[0].kind,
    ).toBe('radial');
    expect(
      recommend(ctx({ scene: 'objects', people: 0, features: { ...base, vanish: null, diagonal: { dir: 1, strength: 0.5 } } }))[0].kind,
    ).toBe('diagonal');
  });
  it('đường chân trời chỉ cần căn theo chiều dọc', () => {
    const p = placementFor(
      'thirds',
      ctx({ scene: 'geometry', people: 0, axis: 'y', anchor: { x: 0.5, y: 0.5 },
        features: { focus: null, horizon: { y: 0.5, strength: 0.8 }, vanish: null, diagonal: null, symmetry: 0, framed: false, calmSky: true, foreground: 2 } }),
    )!;
    expect(p.axis).toBe('y');
    expect(p.target.y).toBeCloseTo(1 / 3);
  });
  it('mỗi mẫu có điểm đặt riêng khớp với hình vẽ', () => {
    const eye = spiralPoints(1000, 1000 / (3 / 4)).eye;
    const p = placementFor('golden_spiral', ctx({}))!;
    expect(p.target.x).toBeCloseTo(eye.x / 1000, 2);
    expect(p.target.y).toBeCloseTo(eye.y / (1000 / (3 / 4)), 2);
    const d = placementFor('diagonal', ctx({ anchor: { x: 0.7, y: 0.3 } }))!;
    expect(d.target).toEqual({ x: 2 / 3, y: 1 / 3 });
  });
});

describe('Gợi ý tự động khi không nhận được vật', () => {
  const sampleWith = (scene: NonNullable<ReturnType<typeof inspectPixels>['scene']>) => ({
    ...inspectPixels(grayOf((x, y) => 60 + noise(x, y) * 90), W, H),
    scene,
  });
  it('dùng điểm nổi bật làm chủ thể, không bắt người dùng chạm', () => {
    const r = adviseScene(
      [],
      sampleWith({ focus: { x: 0.6, y: 0.45, strength: 0.8 }, horizon: null, vanish: null, diagonal: null, symmetry: 0, framed: false, calmSky: false, foreground: 1 }),
    );
    expect(r.anchor).toEqual({ x: 0.6, y: 0.45 });
    expect(r.target).not.toBeNull();
    expect(r.options.length).toBeGreaterThan(1);
  });
  it('giữ mẫu người dùng chọn và đo theo mẫu đó', () => {
    const face: SightDetection = { kind: 'face', label: 'face', score: 0.9, box: { x: 0.3, y: 0.2, width: 0.2, height: 0.2 }, anchor: { x: 0.4, y: 0.3 } };
    const r = adviseScene([face], sampleWith({ focus: null, horizon: null, vanish: null, diagonal: null, symmetry: 0, framed: false, calmSky: false, foreground: 1 }), null, { pinned: 'cross' });
    expect(r.kind).toBe('cross');
    expect(r.target).toEqual({ x: 0.5, y: 0.4 });
  });
});

describe('Cảm biến cân máy', () => {
  it('đứng thẳng là 0°, xoay theo chiều kim đồng hồ là dương', () => {
    expect(readLevel(0, 9.8, 0)!.roll).toBeCloseTo(0);
    const s = Math.sin((10 * Math.PI) / 180),
      c = Math.cos((10 * Math.PI) / 180);
    expect(readLevel(-9.8 * s, 9.8 * c, 0)!.roll).toBeCloseTo(10);
  });
  it('nằm ngửa là phẳng, chĩa xuống là pitch dương', () => {
    expect(readLevel(0, 0.5, 9.7)!.flat).toBe(true);
    expect(readLevel(0, 8, 5.6)!.pitch).toBeGreaterThan(30);
  });
});
