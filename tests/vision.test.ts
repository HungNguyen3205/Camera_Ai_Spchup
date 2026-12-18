import { describe, expect, it } from 'vitest';
import { adviseScene, normalizedBox, smoothSubject, type SightDetection } from '../src/lib/vision';
import type { LiveSample } from '../src/lib/live';
const sample: LiveSample = { signature: new Uint8Array(16), brightness: .5, contrast: .2, motion: 0, suggested: 'diagonal', instruction: 'Thử đường chéo.', reason: 'Có cạnh chéo.', usable: true };
const face: SightDetection = { kind: 'face', label: 'face', score: .95, box: { x: .2, y: .15, width: .2, height: .3 }, anchor: { x: 1/3, y: 1/3 } };
describe('Nhận hình trên thiết bị và căn bố cục', () => {
  it('đổi bbox pixel về cùng tọa độ crop, chặn box ngoài khung', () => {
    expect(normalizedBox({ originX: 32, originY: 48, width: 160, height: 96 }, 320, 240)).toEqual({ x: .1, y: .2, width: .5, height: .39999999999999997 });
    expect(normalizedBox({ originX: -30, originY: -20, width: 500, height: 400 }, 320, 240)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });
  it('nhận người và xác nhận căn gần giao điểm bằng mắt đã phát hiện', () => {
    const r = adviseScene([face], sample);
    expect(r.scene).toBe('people'); expect(r.aligned).toBe(true); expect(r.kind).toBe('thirds');
    expect(r.target).toEqual({ x: 1/3, y: 1/3 });
  });
  it('đổi hướng dấu căn theo vị trí chủ thể mới ngay, không đợi cloud', () => {
    const r = adviseScene([{ ...face, box: { ...face.box, x: .7 }, anchor: { x: .82, y: .5 } }], sample);
    expect(r.target?.x).toBe(2/3); expect(r.instruction).toContain('bên phải'); expect(r.aligned).toBe(false);
  });
  it('ưu tiên khuôn mặt trước đồ vật, không xác định danh tính', () => {
    const r = adviseScene([{ kind: 'object', label: 'chair', score: .99, box: { x: .1, y: .1, width: .8, height: .8 } }, face], sample);
    expect(r.subject?.kind).toBe('face'); expect(r.instruction).not.toContain('chair');
  });
  it('cân nhóm bằng khung chung thay vì chỉ chọn một khuôn mặt', () => {
    const r = adviseScene([face, { ...face, box: { ...face.box, x: .6 } }], sample);
    expect(r.kind).toBe('cross'); expect(r.target?.x).toBe(.5); expect(r.subject?.box.width).toBeCloseTo(.6);
  });
  it('không vẽ hộp người nếu confidence thấp hoặc ảnh quá tối', () => {
    expect(adviseScene([{ ...face, score: .2 }], sample).subject).toBeNull();
    expect(adviseScene([face], { ...sample, usable: false }).subject).toBeNull();
  });
  it('giữ bố cục trước khi vị trí ở giữa đổi rất ít, tránh nhảy trái/phải', () => {
    const r = adviseScene([{ ...face, anchor: { x: .5, y: .4 } }], sample, { x: 2/3, y: 1/3 });
    expect(r.target?.x).toBe(2/3);
  });
  it('làm mượt khi đứng yên, không kéo bbox cũ theo cảnh vừa lia', () => {
    const next = { ...face, box: { ...face.box, x: .22 } };
    expect(smoothSubject(next, face, 0).box.x).toBeCloseTo(.215);
    expect(smoothSubject(next, face, .2)).toBe(next);
    expect(smoothSubject({ ...next, box: { ...next.box, x: .8 } }, face, 0).box.x).toBe(.8);
  });
});
