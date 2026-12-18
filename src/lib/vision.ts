import type { CompositionId } from '../../shared/compositions';
import type { LiveSample } from './live';

export type Box = { x: number; y: number; width: number; height: number };
export type SightDetection = {
  kind: 'face' | 'person' | 'object';
  label: string;
  score: number;
  box: Box;
  anchor?: { x: number; y: number };
};
export type SightResult = {
  id: number;
  capturedAt: number;
  inferenceMs: number;
  detections: SightDetection[];
  sample: LiveSample;
};
export type InstantAdvice = {
  kind: CompositionId;
  alternatives: CompositionId[];
  instruction: string;
  reason: string;
  scene: 'people' | 'objects' | 'geometry';
  subject: SightDetection | null;
  target: { x: number; y: number } | null;
  anchor: { x: number; y: number } | null;
  aligned: boolean;
};
const clamp = (n: number) => Math.min(1, Math.max(0, n));
export function normalizedBox(
  box: { originX: number; originY: number; width: number; height: number },
  w: number,
  h: number,
): Box {
  const x = clamp(box.originX / w),
    y = clamp(box.originY / h);
  return {
    x,
    y,
    width: Math.max(0, clamp((box.originX + box.width) / w) - x),
    height: Math.max(0, clamp((box.originY + box.height) / h) - y),
  };
}
export function boxIou(a: Box, b: Box) {
  const area =
    Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return area / Math.max(0.00001, a.width * a.height + b.width * b.height - area);
}
export function smoothSubject(
  current: SightDetection,
  previous: SightDetection | null,
  motion: number,
): SightDetection {
  if (
    !previous ||
    previous.kind !== current.kind ||
    motion > 0.06 ||
    boxIou(current.box, previous.box) < 0.35
  )
    return current;
  const mix = (a: number, b: number) => a * 0.25 + b * 0.75;
  return {
    ...current,
    box: {
      x: mix(previous.box.x, current.box.x),
      y: mix(previous.box.y, current.box.y),
      width: mix(previous.box.width, current.box.width),
      height: mix(previous.box.height, current.box.height),
    },
    anchor:
      current.anchor && previous.anchor
        ? {
            x: mix(previous.anchor.x, current.anchor.x),
            y: mix(previous.anchor.y, current.anchor.y),
          }
        : current.anchor,
  };
}
export function adviseScene(
  detections: SightDetection[],
  sample: LiveSample,
  previousTarget?: { x: number; y: number } | null,
): InstantAdvice {
  const usable = detections.filter((d) => d.score >= 0.55 && d.box.width * d.box.height > 0.002);
  const faces = usable.filter((d) => d.kind === 'face');
  const people = usable.filter((d) => d.kind === 'person');
  const priority = faces.length ? faces : people.length ? people : usable;
  const subject =
    [...priority].sort(
      (a, b) =>
        b.score * Math.sqrt(b.box.width * b.box.height) -
        a.score * Math.sqrt(a.box.width * a.box.height),
    )[0] ?? null;
  if (!subject || !sample.usable)
    return {
      kind: sample.suggested,
      alternatives: ['thirds', 'diagonal', 'frame'],
      instruction: sample.instruction,
      reason: sample.reason,
      scene: 'geometry',
      subject: null,
      anchor: null,
      target: null,
      aligned: false,
    };
  const human = subject.kind !== 'object';
  const group = Math.max(faces.length, people.length) >= 2;
  let box = subject.box;
  if (group) {
    const boxes = (faces.length >= people.length ? faces : people).map((d) => d.box);
    const x = Math.min(...boxes.map((b) => b.x)),
      y = Math.min(...boxes.map((b) => b.y));
    box = {
      x,
      y,
      width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
      height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
    };
  }
  const anchor = group
    ? { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    : (subject.anchor ?? {
        x: box.x + box.width / 2,
        y: box.y + box.height * (subject.kind === 'person' ? 0.22 : 0.5),
      });
  const centered = group || box.width > 0.55;
  const x = centered
    ? 0.5
    : anchor.x < 0.43
      ? 1 / 3
      : anchor.x > 0.57
        ? 2 / 3
        : previousTarget?.x === 2 / 3
          ? 2 / 3
          : 1 / 3;
  const target = { x, y: human ? 1 / 3 : anchor.y > 0.5 ? 2 / 3 : 1 / 3 };
  const aligned = Math.abs(anchor.x - target.x) < 0.065 && Math.abs(anchor.y - target.y) < 0.07;
  const name = group ? 'nhóm người' : human ? 'người' : 'chủ thể';
  const kind: CompositionId = centered ? 'cross' : 'thirds';
  const instruction = aligned
    ? `Vị trí ${name} đang cân. Bạn có thể thử chụp.`
    : human && box.y < 0.02
      ? 'Thử nới khung phía trên chủ thể một chút.'
      : `Thử đặt ${name} gần dấu tròn ${centered ? 'ở giữa' : x < 0.5 ? 'bên trái' : 'bên phải'}.`;
  return {
    kind,
    alternatives: centered ? ['thirds', 'golden_rectangle'] : ['cross', 'golden_rectangle'],
    instruction,
    reason: group
      ? 'Cân cả nhóm trong khung, chừa khoảng trống quanh các gương mặt.'
      : human
        ? 'Vị trí được cập nhật từ người/khuôn mặt đang thấy trong camera.'
        : 'Điểm nhấn được phát hiện trong ảnh; thử cân với khoảng trống xung quanh.',
    scene: human ? 'people' : 'objects',
    subject: { ...subject, box },
    anchor,
    target,
    aligned,
  };
}
