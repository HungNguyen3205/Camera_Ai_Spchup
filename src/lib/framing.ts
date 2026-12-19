import type { ResolvedSubject } from './subjects';
import type { ZoomState } from './zoom';
import { clampZoom } from './zoom';
export type FramingAdvice = {
  action: 'in' | 'out' | 'hold' | 'step_back' | 'step_closer';
  text: string;
  value: number | null;
};
export function framingAdvice(selected: ResolvedSubject, zoom: ZoomState): FramingAdvice | null {
  const subject = selected.entity;
  if (selected.lost)
    return {
      action: zoom.supported && zoom.value > zoom.min ? 'out' : 'step_back',
      text: 'Chưa thấy đủ chủ thể đã chọn. Thử mở rộng khung hoặc chọn lại.',
      value: zoom.supported && zoom.value > zoom.min ? clampZoom(zoom.value / 1.2, zoom) : null,
    };
  if (!subject) return null;
  if (subject.kind === 'region')
    return {
      action: 'hold',
      text: 'Gemini có thể xem vùng đã khoanh để tư vấn khoảng cách phù hợp.',
      value: null,
    };
  const b = subject.box,
    size = Math.max(b.width, b.height),
    margin = Math.min(b.x, b.y, 1 - b.x - b.width, 1 - b.y - b.height);
  const upper = subject.kind === 'group' ? 0.82 : subject.extent === 'face' ? 0.58 : 0.78;
  const lower = subject.kind === 'group' ? 0.45 : subject.extent === 'face' ? 0.22 : 0.3;
  if (size > upper || margin < 0.025) {
    const possible = zoom.supported && zoom.value > zoom.min + zoom.step / 2;
    return {
      action: possible ? 'out' : 'step_back',
      text:
        subject.kind === 'group'
          ? 'Thử mở rộng khung để cả nhóm có khoảng thở.'
          : subject.extent === 'face'
            ? 'Khung mặt đang khá sát. Thử rộng hơn một chút.'
            : 'Chủ thể đang sát mép; thử mở rộng khung.',
      value: possible ? clampZoom(zoom.value / 1.2, zoom) : null,
    };
  }
  if (size < lower) {
    const possible = zoom.supported && zoom.value < zoom.max - zoom.step / 2;
    return {
      action: possible ? 'in' : 'step_closer',
      text:
        subject.kind === 'group'
          ? 'Nhóm còn nhỏ trong ảnh; thử lấy khung gần hơn.'
          : 'Thử lấy chủ thể gần hơn để giảm chi tiết gây nhiễu.',
      value: possible ? clampZoom(zoom.value * 1.2, zoom) : null,
    };
  }
  return {
    action: 'hold',
    text: 'Khoảng cách đang cân. Thử chờ một khoảnh khắc tự nhiên.',
    value: null,
  };
}
