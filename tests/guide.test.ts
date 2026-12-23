import { describe, expect, it } from 'vitest';
import { GuideSmoother, liveGuide, positionMove, type GuideInput } from '../src/lib/guide';
import type { LiveSample } from '../src/lib/live';
import type { InstantAdvice } from '../src/lib/vision';

const sample: LiveSample = {
  signature: new Uint8Array(16),
  brightness: 0.5,
  contrast: 0.2,
  motion: 0,
  suggested: 'thirds',
  reason: '',
  instruction: 'Thử đưa điểm nhấn gần một giao điểm 1/3.',
  usable: true,
};
const advice = (anchor: { x: number; y: number }, aligned = false): InstantAdvice => ({
  kind: 'thirds',
  alternatives: [],
  options: [],
  instruction: '',
  reason: '',
  why: 'Mắt ở đường 1/3 trên.',
  depthTip: 'Để người đứng cách phông nền vài bước.',
  axis: 'both',
  scene: 'people',
  subject: {
    kind: 'face',
    label: 'face',
    score: 0.9,
    box: { x: 0, y: 0, width: 0.1, height: 0.1 },
  },
  anchor,
  target: { x: 1 / 3, y: 1 / 3 },
  aligned,
});
const base: GuideInput = {
  live: true,
  lost: false,
  advice: null,
  framing: null,
  sample,
  pinnedTip: null,
  fallback: 'Chạm vào chủ thể.',
};

describe('Hướng dẫn trực tiếp một bước', () => {
  it('chủ thể lệch phải thì đưa máy sang phải để chủ thể trượt về trái', () => {
    const m = positionMove({ x: 0.7, y: 1 / 3 }, { x: 1 / 3, y: 1 / 3 });
    expect(m.nudge).toBe('right');
    expect(m.headline).toBe('Đưa máy sang phải');
  });
  it('chủ thể lệch trái một chút thì đưa máy sang trái một chút', () => {
    const m = positionMove({ x: 0.25, y: 0.35 }, { x: 1 / 3, y: 1 / 3 });
    expect(m.nudge).toBe('left');
    expect(m.headline).toContain('một chút');
  });
  it('chủ thể quá thấp thì hạ máy, quá cao thì nâng máy', () => {
    expect(positionMove({ x: 1 / 3, y: 0.7 }, { x: 1 / 3, y: 1 / 3 }).nudge).toBe('down');
    expect(positionMove({ x: 1 / 3, y: 0.05 }, { x: 1 / 3, y: 1 / 3 }).nudge).toBe('up');
  });
  it('ưu tiên ánh sáng, rồi khoảng cách, rồi vị trí', () => {
    const dark = liveGuide({
      ...base,
      advice: advice({ x: 0.7, y: 0.5 }),
      sample: { ...sample, usable: false, brightness: 0.02 },
    });
    expect(dark.step).toBe('light');
    expect(dark.headline).toBe('Tìm chỗ sáng hơn');
    const far = liveGuide({
      ...base,
      advice: advice({ x: 0.7, y: 0.5 }),
      framing: { action: 'step_closer', text: 'Tiến gần hơn.', value: null },
    });
    expect(far.step).toBe('distance');
    expect(far.nudge).toBe('in');
    expect(liveGuide({ ...base, advice: advice({ x: 0.7, y: 0.5 }) }).step).toBe('position');
  });
  it('chỉ báo sẵn sàng khi đã căn, đủ khoảng cách và máy đứng yên', () => {
    const shaky = liveGuide({
      ...base,
      advice: advice({ x: 1 / 3, y: 1 / 3 }, true),
      sample: { ...sample, motion: 0.1 },
    });
    expect(shaky.step).toBe('steady');
    expect(shaky.score).toBeLessThan(0.9);
    const ready = liveGuide({ ...base, advice: advice({ x: 1 / 3, y: 1 / 3 }, true) });
    expect(ready.tone).toBe('ready');
    expect(ready.score).toBeGreaterThan(0.95);
  });
  it('điểm tăng dần khi chủ thể tiến về mục tiêu', () => {
    const far = liveGuide({ ...base, advice: advice({ x: 0.8, y: 0.6 }) }).score;
    const near = liveGuide({ ...base, advice: advice({ x: 0.38, y: 0.36 }) }).score;
    expect(near).toBeGreaterThan(far);
  });
  it('mất dấu chủ thể thì yêu cầu tìm lại, không chỉ hướng bừa', () => {
    const g = liveGuide({ ...base, lost: true, advice: advice({ x: 0.8, y: 0.6 }) });
    expect(g.step).toBe('subject');
    expect(g.score).toBeLessThan(0.1);
  });
  it('ảnh có sẵn không bảo người dùng di chuyển máy', () => {
    const g = liveGuide({ ...base, live: false, advice: advice({ x: 0.8, y: 0.6 }) });
    expect(g.nudge).toBeNull();
    expect(g.headline).not.toContain('máy');
  });
  it('mẫu giữ thủ công được đo theo điểm đặt của chính mẫu đó', () => {
    const g = liveGuide({
      ...base,
      advice: advice({ x: 1 / 3, y: 1 / 3 }, true),
      pinnedTip: 'Theo đường chữ S.',
    });
    expect(g.tone).toBe('ready');
    const none = liveGuide({
      ...base,
      advice: { ...advice({ x: 1 / 3, y: 1 / 3 }), target: null, anchor: null },
      pinnedTip: 'Theo đường chữ S.',
    });
    expect(none.tone).not.toBe('ready');
  });
  it('lời vị trí nói rõ vì sao, lúc sẵn sàng đưa mẹo chiều sâu', () => {
    expect(liveGuide({ ...base, advice: advice({ x: 0.7, y: 0.5 }) }).detail).toContain(
      'Mắt ở đường 1/3 trên.',
    );
    expect(liveGuide({ ...base, advice: advice({ x: 1 / 3, y: 1 / 3 }, true) }).detail).toContain(
      'Mẹo chiều sâu',
    );
  });
  it('máy nghiêng thì nhắc cầm thẳng trước khi căn vị trí', () => {
    const tilted = liveGuide({
      ...base,
      advice: { ...advice({ x: 0.7, y: 0.5 }), scene: 'geometry' },
      level: { roll: 6, pitch: 0, flat: false },
    });
    expect(tilted.step).toBe('level');
    const flat = liveGuide({
      ...base,
      advice: advice({ x: 0.7, y: 0.5 }),
      level: { roll: 6, pitch: 80, flat: true },
    });
    expect(flat.step).toBe('position');
    // People tolerate a little more tilt than horizons.
    expect(
      liveGuide({
        ...base,
        advice: advice({ x: 0.7, y: 0.5 }),
        level: { roll: 4, pitch: 0, flat: false },
      }).step,
    ).toBe('position');
  });
  it('camera sau chĩa xuống người thì nhắc hạ máy ngang tầm mắt', () => {
    const g = liveGuide({
      ...base,
      advice: advice({ x: 0.7, y: 0.5 }),
      level: { roll: 0, pitch: 35, flat: false },
      rear: true,
    });
    expect(g.step).toBe('angle');
    expect(
      liveGuide({
        ...base,
        advice: advice({ x: 0.7, y: 0.5 }),
        level: { roll: 0, pitch: 35, flat: false },
        rear: false,
      }).step,
    ).toBe('position');
  });
  it('đường chân trời chỉ cần nâng/hạ máy', () => {
    const m = positionMove({ x: 0.9, y: 0.5 }, { x: 0.5, y: 1 / 3 }, 'y');
    expect(m.nudge).toBe('down');
  });
});

describe('Ổn định lời hướng dẫn', () => {
  const ready = liveGuide({ ...base, advice: advice({ x: 1 / 3, y: 1 / 3 }, true) });
  const search = liveGuide({ ...base, advice: null });
  it('bỏ qua một khung nhận diện rơi mất, không nhảy lời', () => {
    const s = new GuideSmoother(600);
    expect(s.next(ready, 0, 'a').step).toBe('ready');
    expect(s.next(search, 200, 'a').step).toBe('ready');
    expect(s.next(ready, 400, 'a').step).toBe('ready');
    expect(s.next(search, 700, 'a').step).toBe('ready');
  });
  it('đổi lời khi trạng thái mới giữ đủ lâu', () => {
    const s = new GuideSmoother(600);
    s.next(ready, 0, 'a');
    s.next(search, 100, 'a');
    expect(s.next(search, 500, 'a').step).toBe('ready');
    expect(s.next(search, 750, 'a').step).toBe('subject');
  });
  it('người dùng đổi chủ thể thì phản hồi ngay', () => {
    const s = new GuideSmoother(600);
    s.next(ready, 0, 'a');
    expect(s.next(search, 50, 'b').step).toBe('subject');
  });
});
