import { describe, expect, it } from 'vitest';
import { cropRect, outputSize } from '../src/lib/geometry';
import { analysisSchema, isCurrentResult } from '../shared/schema';
describe('Crop và dữ liệu gợi ý', () => {
  it('crop video ngang về ảnh dọc, không kéo méo', () => {
    expect(cropRect(1920, 1080, 0.75)).toEqual({ sx: 555, sy: 0, sw: 810, sh: 1080 });
    expect(outputSize(810, 1080, 1024)).toEqual({ width: 768, height: 1024 });
  });
  it('crop nguồn dọc sang phong cảnh', () =>
    expect(cropRect(1080, 1920, 4 / 3)).toEqual({ sx: 0, sy: 555, sw: 1080, sh: 810 }));
  it('không upscale nguồn nhỏ và từ chối nguồn chưa sẵn sàng', () => {
    expect(outputSize(400, 300, 1024)).toEqual({ width: 400, height: 300 });
    expect(() => cropRect(0, 1080, 1)).toThrow();
  });
  it('bỏ phản hồi sai khung hoặc phiên cũ', () => {
    expect(isCurrentResult('new', 'old', 2, 2)).toBe(false);
    expect(isCurrentResult('frame', 'frame', 2, 3)).toBe(false);
    expect(isCurrentResult('frame', 'frame', 3, 3)).toBe(true);
  });
  it('từ chối tọa độ ngoài ảnh, thiếu hành động và quá nhiều gợi ý', () => {
    const r = {
      status: 'ok',
      sceneMatch: true,
      summary: 'Khung rõ.',
      assessment: 'good',
      primaryTip: {
        actor: 'photographer',
        action: 'hold',
        instruction: 'Giữ khung này và thử chụp.',
        reason: 'Chủ thể rõ.',
      },
      extraTips: [],
      overlay: null,
    };
    expect(analysisSchema.safeParse(r).success).toBe(true);
    expect(analysisSchema.safeParse({ ...r, primaryTip: null }).success).toBe(false);
    expect(
      analysisSchema.safeParse({ ...r, overlay: { type: 'horizon', x: 1.5, y: 0.4 } }).success,
    ).toBe(false);
    expect(analysisSchema.safeParse({ ...r, extraTips: ['a', 'b', 'c'] }).success).toBe(false);
  });
});
