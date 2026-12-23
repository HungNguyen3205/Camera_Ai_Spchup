import type { CompositionId } from '../../shared/compositions';
import type { LiveSample } from './live';
import {
  depthTip,
  placementFor,
  recommend,
  type Axis,
  type ComposeContext,
  type Recommendation,
  type SceneKind,
} from './compose';

export type Box = { x: number; y: number; width: number; height: number };
export type SightDetection = {
  kind: 'face' | 'person' | 'object';
  label: string;
  score: number;
  box: Box;
  anchor?: { x: number; y: number };
  /** Faces only: -1..1, which way the face turns on screen (positive = right). */
  look?: number;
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
  /** Compositions that suit this scene, best first, each with a short reason. */
  options: Recommendation[];
  instruction: string;
  reason: string;
  /** Why the target position looks good, in plain words. */
  why: string;
  /** A tip for depth, shown once the frame is placed. */
  depthTip: string;
  scene: SceneKind;
  subject: SightDetection | null;
  target: { x: number; y: number } | null;
  anchor: { x: number; y: number } | null;
  /** 'y' when only the height matters, such as for a horizon. */
  axis: Axis;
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
export type AdviseOptions = {
  /** A composition the user chose; its own target is measured instead of the automatic one. */
  pinned?: CompositionId | null;
  flipped?: boolean;
  /** Frame width / height. */
  aspect?: number;
  previousTarget?: { x: number; y: number } | null;
};
export function adviseScene(
  detections: SightDetection[],
  sample: LiveSample,
  previousTarget?: { x: number; y: number } | null,
  options: AdviseOptions = {},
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
  const f = sample.scene;
  const base = {
    features: f,
    flipped: !!options.flipped,
    aspect: options.aspect ?? 3 / 4,
    previousTarget: previousTarget ?? options.previousTarget ?? null,
  };
  if (!sample.usable)
    return {
      kind: options.pinned ?? sample.suggested,
      alternatives: ['thirds', 'diagonal', 'frame'],
      options: [],
      instruction: sample.instruction,
      reason: sample.reason,
      why: '',
      depthTip: '',
      scene: 'geometry',
      subject: null,
      anchor: null,
      target: null,
      axis: 'both',
      aligned: false,
    };
  let ctx: ComposeContext;
  let box: Box | null = null;
  if (!subject) {
    // Nothing recognised: place the horizon, the convergence point or the most
    // eye-catching spot, so any scene gets guidance without tapping.
    const focus =
      f?.focus && (!f.horizon || f.focus.strength > (f.horizon.strength > 0.3 ? 0.6 : 0.25))
        ? f.focus
        : null;
    const anchor = f?.vanish
      ? { x: f.vanish.x, y: f.vanish.y }
      : focus
        ? { x: focus.x, y: focus.y }
        : f?.horizon
          ? { x: 0.5, y: f.horizon.y }
          : null;
    ctx = {
      ...base,
      scene: 'geometry',
      anchor,
      axis: !f?.vanish && !focus && f?.horizon ? 'y' : 'both',
      people: 0,
      size: 0,
      look: 0,
    };
  } else {
    const human = subject.kind !== 'object';
    const count = Math.max(faces.length, people.length);
    const group = count >= 2;
    box = subject.box;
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
      ? { x: box.x + box.width / 2, y: box.y + box.height * (faces.length ? 0.5 : 0.2) }
      : (subject.anchor ?? {
          x: box.x + box.width / 2,
          y: box.y + box.height * (subject.kind === 'person' ? 0.22 : 0.5),
        });
    ctx = {
      ...base,
      scene: human ? 'people' : 'objects',
      anchor,
      axis: 'both',
      people: human ? Math.max(1, count) : 0,
      size: box.height,
      look: !group && human ? (subject.look ?? 0) : 0,
    };
  }
  let ranked = recommend(ctx);
  // A subject that fills the frame cannot move to a third; centre it instead.
  if (box && box.width > 0.55 && ctx.people < 2)
    ranked = [
      { kind: 'cross', reason: 'Chủ thể chiếm gần hết khung: đặt vào giữa cho cân.' },
      ...ranked.filter((r) => r.kind !== 'cross'),
    ];
  const kind = options.pinned ?? ranked[0].kind;
  const place = placementFor(kind, ctx);
  const anchor = ctx.anchor;
  const target = place?.target ?? null;
  const axis = place?.axis ?? ctx.axis;
  const aligned =
    !!anchor &&
    !!target &&
    (axis === 'y' || Math.abs(anchor.x - target.x) < 0.065) &&
    (axis === 'x' || Math.abs(anchor.y - target.y) < 0.07);
  const name = place?.name ?? 'điểm nhấn';
  const reason = ranked.find((r) => r.kind === kind)?.reason ?? (place?.why || sample.reason);
  const side = !target
    ? ''
    : axis === 'y'
      ? target.y < 0.5
        ? 'ở đường 1/3 trên'
        : 'ở đường 1/3 dưới'
      : Math.abs(target.x - 0.5) < 0.02
        ? 'ở giữa'
        : target.x < 0.5
          ? 'bên trái'
          : 'bên phải';
  const instruction = !target
    ? sample.instruction
    : aligned
      ? `Vị trí ${name} đang cân. Bạn có thể thử chụp.`
      : ctx.scene === 'people' && box && box.y < 0.02
        ? 'Thử nới khung phía trên chủ thể một chút.'
        : axis === 'y'
          ? `Thử đưa ${name} về ${side.replace('ở ', '')}.`
          : `Thử đặt ${name} gần dấu tròn ${side}.`;
  return {
    kind,
    alternatives: ranked.map((r) => r.kind).filter((k) => k !== kind),
    options: ranked,
    instruction,
    reason,
    why: place?.why ?? '',
    depthTip: depthTip(ctx),
    scene: ctx.scene,
    subject: subject && box ? { ...subject, box } : null,
    anchor,
    target,
    axis,
    aligned,
  };
}
