import type { FramingAdvice } from './framing';
import type { LiveSample } from './live';
import type { InstantAdvice } from './vision';
import type { Axis } from './compose';
import { needsLevel, type DeviceLevel } from './level';

/**
 * One instruction at a time, in the order a photographer would fix things:
 * find the subject → light → level/angle → distance → position → steadiness → shoot.
 *
 * Directions describe moving the phone. Detections are already in displayed
 * coordinates (mirrored for the selfie preview). Moving the phone right slides
 * the scene left on screen for both the rear camera and a mirrored preview, so
 * the same rule holds for both and no mirror branch is needed.
 */
export type GuideStep =
  'subject' | 'light' | 'level' | 'angle' | 'distance' | 'position' | 'steady' | 'ready';
export type GuideTone = 'search' | 'adjust' | 'almost' | 'ready';
export type Nudge = 'left' | 'right' | 'up' | 'down' | 'in' | 'out' | null;
export type LiveGuide = {
  step: GuideStep;
  tone: GuideTone;
  /** 0..1, shown as the light around the shutter. */
  score: number;
  headline: string;
  detail: string;
  /** Which way to move the phone, for the edge cue on the viewfinder. */
  nudge: Nudge;
};
export type GuideInput = {
  /** Live camera or a still picked from the device. A still cannot be re-aimed. */
  live: boolean;
  lost: boolean;
  advice: InstantAdvice | null;
  framing: FramingAdvice | null;
  sample: LiveSample | null | undefined;
  /** A composition the user pinned; its own target is measured. */
  pinnedTip: string | null;
  fallback: string;
  /** Phone tilt, when the sensor is available. */
  level?: DeviceLevel | null;
  /** The rear camera, which can aim down at people. */
  rear?: boolean;
};

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const FAR = 0.18;

export function positionMove(
  anchor: { x: number; y: number },
  target: { x: number; y: number },
  axis: Axis = 'both',
): { nudge: Nudge; headline: string; distance: number } {
  // Subject has to travel target - anchor on screen; the phone moves the other way.
  const dx = axis === 'y' ? 0 : target.x - anchor.x,
    dy = axis === 'x' ? 0 : target.y - anchor.y,
    distance = Math.hypot(dx, dy);
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const amount = distance > FAR ? '' : ' một chút';
  if (horizontal)
    return dx < 0
      ? { nudge: 'right', headline: `Đưa máy sang phải${amount}`, distance }
      : { nudge: 'left', headline: `Đưa máy sang trái${amount}`, distance };
  return dy < 0
    ? { nudge: 'down', headline: `Hạ máy xuống${amount}`, distance }
    : { nudge: 'up', headline: `Nâng máy lên${amount}`, distance };
}

const framingMove: Record<
  Exclude<FramingAdvice['action'], 'hold'>,
  { headline: string; nudge: Nudge }
> = {
  in: { headline: 'Zoom gần hơn', nudge: 'in' },
  out: { headline: 'Mở rộng khung', nudge: 'out' },
  step_back: { headline: 'Lùi lại một bước', nudge: 'out' },
  step_closer: { headline: 'Tiến lại gần hơn', nudge: 'in' },
};

export function liveGuide(i: GuideInput): LiveGuide {
  const s = i.sample;
  const light = !s ? 0.7 : s.usable ? 1 : 0.2;
  const steady = clamp(1 - (s?.motion ?? 0) / 0.12);
  const target = i.advice?.target ?? null,
    anchor = i.advice?.anchor ?? null,
    axis = i.advice?.axis ?? 'both';
  const distance =
    target && anchor
      ? Math.hypot(axis === 'y' ? 0 : target.x - anchor.x, axis === 'x' ? 0 : target.y - anchor.y)
      : null;
  const place = distance === null ? 0.6 : clamp(1 - distance / 0.3);
  const framed = !i.framing || i.framing.action === 'hold' ? 1 : 0.45;
  const score = clamp(0.5 * place + 0.2 * framed + 0.15 * steady + 0.15 * light);
  const name =
    axis === 'y'
      ? 'đường chân trời'
      : i.advice?.scene === 'people'
        ? i.advice.subject?.kind === 'face'
          ? 'mắt'
          : 'người'
        : i.advice?.scene === 'objects'
          ? 'chủ thể'
          : 'điểm nổi bật';
  const why = i.advice?.why ? ` ${i.advice.why}` : '';
  const result = (
    step: GuideStep,
    tone: GuideTone,
    headline: string,
    detail: string,
    nudge: Nudge = null,
    value = score,
  ): LiveGuide => ({ step, tone, score: value, headline, detail, nudge });

  if (i.lost)
    return result(
      'subject',
      'search',
      'Tìm lại chủ thể',
      'Lia máy thật chậm hoặc lùi ra. Chạm vào chủ thể khi nó hiện lại.',
      'out',
      0.08,
    );
  if (!i.live)
    return result(
      i.advice?.aligned ? 'ready' : 'position',
      i.advice?.aligned ? 'ready' : 'adjust',
      i.advice?.aligned ? 'Bố cục đã cân' : 'Gợi ý cho ảnh này',
      i.pinnedTip ?? i.advice?.instruction ?? i.fallback,
      null,
    );
  if (s && !s.usable)
    return result(
      'light',
      'search',
      s.brightness <= 0.055
        ? 'Tìm chỗ sáng hơn'
        : s.brightness >= 0.965
          ? 'Tránh nguồn sáng'
          : 'Tìm cảnh có chi tiết',
      s.instruction,
      null,
      Math.min(score, 0.25),
    );
  if (needsLevel(i.level ?? null, i.advice?.scene !== 'people'))
    return result(
      'level',
      'adjust',
      'Cầm máy cho thẳng',
      'Xoay nhẹ máy đến khi vạch ngang giữa màn hình chuyển xanh. Ảnh nghiêng trông như bị đổ.',
      null,
      Math.min(score, 0.6),
    );
  if (i.rear && i.advice?.scene === 'people' && i.level && !i.level.flat && i.level.pitch > 25)
    return result(
      'angle',
      'adjust',
      'Hạ máy ngang tầm mắt',
      'Chụp chúi từ trên xuống làm người thấp và nhỏ đi. Khuỵu gối hoặc hạ máy xuống ngang mắt họ.',
      'down',
      Math.min(score, 0.6),
    );
  if (i.framing && i.framing.action !== 'hold') {
    const m = framingMove[i.framing.action];
    return result('distance', 'adjust', m.headline, i.framing.text, m.nudge);
  }
  if (target && anchor && !i.advice?.aligned) {
    const m = positionMove(anchor, target, axis);
    return result(
      'position',
      m.distance > FAR ? 'adjust' : 'almost',
      m.headline,
      `${name[0].toUpperCase()}${name.slice(1)} sẽ trượt vào vòng tròn sáng.${why}`,
      m.nudge,
    );
  }
  if (!target || !anchor) {
    if (i.pinnedTip) return result('position', 'almost', 'Căn theo mẫu bạn chọn', i.pinnedTip);
    return result(
      'subject',
      'search',
      'Hướng máy vào thứ bạn muốn chụp',
      'AI sẽ tự tìm điểm nhấn và chỉ cách căn khung. Có thể chạm để chọn vật khác.',
      null,
      Math.min(score, 0.55),
    );
  }
  if (steady < 0.6)
    return result(
      'steady',
      'almost',
      'Giữ máy yên một nhịp',
      'Bố cục đã đúng. Thở ra nhẹ rồi bấm chụp.',
      null,
      Math.min(score, 0.85),
    );
  return result(
    'ready',
    'ready',
    'Đẹp rồi, bấm chụp',
    i.advice?.depthTip
      ? `Mẹo chiều sâu: ${i.advice.depthTip}`
      : 'Vị trí, khoảng cách và ánh sáng đều đang cân.',
    null,
    Math.max(score, 0.96),
  );
}

/**
 * Detection results arrive unevenly and a late frame is dropped, so the raw
 * guide can flicker between steps. A new instruction is shown only after it has
 * held for `hold` ms; the score eases rather than jumps. A changed context (the
 * user picked another subject, pattern or image) takes effect at once.
 */
export class GuideSmoother {
  private shown: LiveGuide | null = null;
  private pending: { key: string; since: number } | null = null;
  private context = '';
  constructor(private hold = 600) {}
  next(raw: LiveGuide, now: number, context: string): LiveGuide {
    const key = `${raw.step}|${raw.nudge}|${raw.headline}`;
    const shownKey = this.shown && `${this.shown.step}|${this.shown.nudge}|${this.shown.headline}`;
    if (!this.shown || context !== this.context) {
      this.context = context;
      this.pending = null;
      return (this.shown = raw);
    }
    const score = this.shown.score + (raw.score - this.shown.score) * 0.4;
    if (key === shownKey) {
      this.pending = null;
      return (this.shown = { ...raw, score });
    }
    if (this.pending?.key !== key) this.pending = { key, since: now };
    else if (now - this.pending.since >= this.hold) {
      this.pending = null;
      return (this.shown = { ...raw, score });
    }
    return this.shown;
  }
}
