import { describe, it, expect } from 'vitest';
import {
  EntityTracker,
  chooseEntity,
  chooseRegion,
  hitEntity,
  rawEntities,
  regionFromPoints,
  resolveSubject,
} from '../src/lib/subjects';
import { framingAdvice } from '../src/lib/framing';
import { clampZoom, noZoom, readZoom, zoomStops } from '../src/lib/zoom';
import { cropRect, ratios, setScreenRatio } from '../src/lib/geometry';
import type { SightDetection } from '../src/lib/vision';
const face: SightDetection = {
  kind: 'face',
  label: 'face',
  score: 0.95,
  box: { x: 0.2, y: 0.2, width: 0.15, height: 0.2 },
  anchor: { x: 0.275, y: 0.26 },
};
const person: SightDetection = {
  kind: 'person',
  label: 'person',
  score: 0.8,
  box: { x: 0.15, y: 0.1, width: 0.25, height: 0.75 },
};
const object: SightDetection = {
  kind: 'object',
  label: 'bottle',
  score: 0.9,
  box: { x: 0.75, y: 0.55, width: 0.1, height: 0.2 },
};
const zoom = { ...noZoom, supported: true, min: 1, max: 3, step: 0.1, value: 1.5 };
describe('Chủ thể được chạm chọn và camera zoom', () => {
  it('ghép mặt với cơ thể, không đếm một người hai lần', () => {
    const e = rawEntities([face, person, object]);
    expect(e).toHaveLength(2);
    expect(e.find((x) => x.kind === 'person')?.extent).toBe('body');
    expect(e.find((x) => x.kind === 'object')?.label).toBe('Chai');
  });
  it('tạo nhóm đúng vùng gộp và vẫn chạm chọn từng người/đồ vật', () => {
    const e = new EntityTracker().update([
      face,
      { ...face, box: { ...face.box, x: 0.6 }, anchor: { x: 0.675, y: 0.26 } },
      object,
    ]);
    const group = e.find((x) => x.kind === 'group')!;
    expect(group.count).toBe(2);
    expect(group.box.width).toBeCloseTo(0.55);
    expect(hitEntity({ x: 0.28, y: 0.27 }, e)?.kind).toBe('person');
    expect(hitEntity({ x: 0.5, y: 0.3 }, e)?.kind).toBe('group');
    expect(hitEntity({ x: 0.8, y: 0.6 }, e)?.kind).toBe('object');
  });
  it('vật được chọn không bị tự đổi sang người lớn hơn trong ảnh', () => {
    const t = new EntityTracker(),
      e = t.update([face, person, object]),
      choice = chooseEntity(e.find((x) => x.kind === 'object')!);
    const next = t.update([face, person, { ...object, box: { ...object.box, x: 0.7 } }]);
    const r = resolveSubject(choice, next);
    expect(r.entity?.kind).toBe('object');
    expect(r.entity?.box.x).toBe(0.7);
  });
  it('mất chủ thể giữ trạng thái mất dấu, không chọn bừa chủ thể khác', () => {
    const t = new EntityTracker(),
      e = t.update([person, object]),
      choice = chooseEntity(e.find((x) => x.kind === 'object')!);
    const r = resolveSubject(choice, t.update([person]));
    expect(r.lost).toBe(true);
    expect(r.entity).toBeNull();
  });
  it('nhóm thiếu thành viên không âm thầm thành một người', () => {
    const t = new EntityTracker(),
      e = t.update([face, { ...face, box: { ...face.box, x: 0.6 } }]);
    const choice = chooseEntity(e.find((x) => x.kind === 'group')!);
    const r = resolveSubject(choice, t.update([face]));
    expect(r.lost).toBe(true);
    expect(r.choice?.count).toBe(2);
    expect(framingAdvice(r, zoom)?.action).toBe('out');
  });
  it('vùng khoanh luôn trong ảnh và không giả là vật đã nhận diện', () => {
    const b = regionFromPoints({ x: 1, y: 1 }, { x: 1, y: 1 });
    expect(b.x + b.width).toBeLessThanOrEqual(1.001);
    expect(b.y + b.height).toBeLessThanOrEqual(1.001);
    const r = resolveSubject(chooseRegion(b), []);
    expect(r.entity?.kind).toBe('region');
    expect(framingAdvice(r, zoom)?.value).toBeNull();
    expect(resolveSubject(r.choice, [], true).lost).toBe(true);
  });
  it('gợi ý zoom vào cho vật nhỏ, không vượt khả năng thật', () => {
    const e = new EntityTracker().update([object])[0],
      r = resolveSubject(chooseEntity(e), [e]);
    const advice = framingAdvice(r, zoom)!;
    expect(advice.action).toBe('in');
    expect(advice.value).toBeGreaterThan(zoom.value);
    expect(advice.value).toBeLessThanOrEqual(zoom.max);
    expect(framingAdvice(r, { ...zoom, value: 3 })?.action).toBe('step_closer');
  });
  it('chủ thể sát mép cần rộng hơn; camera không hỗ trợ thì gợi ý lùi', () => {
    const e = new EntityTracker().update([
        { ...object, box: { x: 0.005, y: 0.1, width: 0.5, height: 0.8 } },
      ])[0],
      r = resolveSubject(chooseEntity(e), [e]);
    expect(framingAdvice(r, zoom)?.action).toBe('out');
    expect(framingAdvice(r, noZoom)?.action).toBe('step_back');
  });
  it('chỉ hiện mức zoom camera có, không bịa nút 0.5x hoặc 2x', () => {
    expect(zoomStops({ ...zoom, min: 1, max: 1.8 })).toEqual([1, 1.8]);
    expect(clampZoom(10, { min: 1, max: 3, step: 0.1 })).toBe(3);
    expect(clampZoom(1.24, zoom)).toBe(1.2);
  });
  it('đọc capability/settings và xử lý thiết bị không có zoom', () => {
    expect(
      readZoom({
        getCapabilities: () => ({}),
        getSettings: () => ({}),
      } as unknown as MediaStreamTrack).supported,
    ).toBe(false);
    expect(
      readZoom({
        getCapabilities: () => ({ zoom: { min: 1, max: 4 } }),
        getSettings: () => ({}),
      } as unknown as MediaStreamTrack).supported,
    ).toBe(false);
    const z = readZoom({
      getCapabilities: () => ({ zoom: { min: 1, max: 4, step: 0.1 } }),
      getSettings: () => ({ zoom: 2 }),
    } as unknown as MediaStreamTrack);
    expect(z).toMatchObject({ supported: true, value: 2, min: 1, max: 4 });
  });
  it('toàn màn hình dùng đúng tỷ lệ viewport khi xoay, crop không méo', () => {
    setScreenRatio(390, 844);
    expect(ratios.full).toBeCloseTo(390 / 844);
    const c = cropRect(1920, 1440, ratios.full);
    expect(c.sw / c.sh).toBeCloseTo(390 / 844);
    setScreenRatio(844, 390);
    expect(ratios.full).toBeCloseTo(844 / 390);
    expect(cropRect(1920, 1440, ratios.full).sw / cropRect(1920, 1440, ratios.full).sh).toBeCloseTo(
      844 / 390,
    );
  });
});
