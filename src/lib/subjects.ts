import { adviseScene, boxIou, type AdviseOptions, type Box, type SightDetection } from './vision';
import type { LiveSample } from './live';
import { createId } from './geometry';

export type Entity = {
  id: string;
  kind: 'person' | 'object' | 'group' | 'region';
  label: string;
  box: Box;
  anchor?: { x: number; y: number };
  /** Faces only: which way the face turns on screen, -1..1. */
  look?: number;
  extent: 'face' | 'body' | 'object' | 'region';
  score: number;
  members: string[];
  count: number;
};
export type SubjectChoice = {
  id: string;
  ids: string[];
  kind: Entity['kind'];
  region?: Box;
  count: number;
} | null;
export type ResolvedSubject = { entity: Entity | null; lost: boolean; choice: SubjectChoice };
const inside = (x: number, y: number, b: Box) =>
  x >= b.x && y >= b.y && x <= b.x + b.width && y <= b.y + b.height;
const names: Record<string, string> = {
  chair: 'Ghế',
  car: 'Ô tô',
  dog: 'Chó',
  cat: 'Mèo',
  bottle: 'Chai',
  cup: 'Cốc',
  'potted plant': 'Chậu cây',
  bicycle: 'Xe đạp',
  motorcycle: 'Xe máy',
  bird: 'Chim',
  bench: 'Ghế băng',
  laptop: 'Máy tính',
  'dining table': 'Bàn',
  book: 'Sách',
  person: 'Người',
  boat: 'Thuyền',
  vase: 'Bình hoa',
};
export function unionBox(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x)),
    y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}
export function rawEntities(detections: SightDetection[]): Omit<Entity, 'id' | 'members'>[] {
  const good = detections.filter((d) => d.score >= 0.55 && d.box.width * d.box.height > 0.002);
  const people = good.filter((d) => d.kind === 'person'),
    faces = good.filter((d) => d.kind === 'face');
  const remaining = new Set(faces);
  const humans = people.map((p) => {
    const f = [...remaining]
      .filter((f) => inside(f.box.x + f.box.width / 2, f.box.y + f.box.height / 2, p.box))
      .sort((a, b) => b.score - a.score)[0];
    if (f) remaining.delete(f);
    return {
      kind: 'person' as const,
      label: 'Người',
      box: p.box,
      anchor: f?.anchor ?? { x: p.box.x + p.box.width / 2, y: p.box.y + p.box.height * 0.2 },
      look: f?.look,
      extent: 'body' as const,
      score: Math.max(p.score, f?.score ?? 0),
      count: 1,
    };
  });
  return [
    ...humans,
    ...[...remaining].map((f) => ({
      kind: 'person' as const,
      label: 'Người',
      box: f.box,
      anchor: f.anchor,
      look: f.look,
      extent: 'face' as const,
      score: f.score,
      count: 1,
    })),
    ...good
      .filter((d) => d.kind === 'object')
      .map((d) => ({
        kind: 'object' as const,
        label: names[d.label] ?? 'Đồ vật',
        box: d.box,
        anchor: d.anchor,
        extent: 'object' as const,
        score: d.score,
        count: 1,
      })),
  ].slice(0, 10);
}
/** Temporary geometric association, not biometric identity or re-identification. */
export class EntityTracker {
  private previous: Entity[] = [];
  private serial = 0;
  private epoch = createId();
  update(detections: SightDetection[], motion = 0): Entity[] {
    if (motion > 0.32) this.previous = [];
    const old = new Set(this.previous);
    const current: Entity[] = rawEntities(detections)
      .sort((a, b) => b.score - a.score)
      .map((raw) => {
        const anchor = raw.anchor ?? {
          x: raw.box.x + raw.box.width / 2,
          y: raw.box.y + raw.box.height / 2,
        };
        const ranked = [...old]
          .filter((p) => p.kind === raw.kind && (raw.kind === 'person' || p.label === raw.label))
          .map((p) => {
            const pa = p.anchor ?? { x: p.box.x + p.box.width / 2, y: p.box.y + p.box.height / 2 };
            const distance = Math.hypot(anchor.x - pa.x, anchor.y - pa.y),
              iou = boxIou(raw.box, p.box);
            return {
              p,
              score: iou + Math.max(0, 0.18 - distance),
              valid: iou > 0.12 || distance < 0.13,
            };
          })
          .filter((p) => p.valid)
          .sort((a, b) => b.score - a.score);
        const match = ranked[0]?.p;
        if (match) old.delete(match);
        return { ...raw, id: match?.id ?? `${this.epoch}.${++this.serial}`, members: [] };
      });
    this.previous = current;
    const humans = current.filter((e) => e.kind === 'person');
    if (humans.length >= 2)
      current.push({
        id:
          'group:' +
          humans
            .map((e) => e.id)
            .sort()
            .join('|'),
        kind: 'group',
        label: `Nhóm ${humans.length} người`,
        box: unionBox(humans.map((e) => e.box)),
        extent: humans.every((e) => e.extent === 'face') ? 'face' : 'body',
        score: Math.min(...humans.map((e) => e.score)),
        members: humans.map((e) => e.id),
        count: humans.length,
      });
    return current;
  }
}
export function hitEntity(point: { x: number; y: number }, entities: Entity[]) {
  return (
    entities
      .filter((e) => inside(point.x, point.y, e.box))
      .sort(
        (a, b) =>
          Number(a.kind === 'group') - Number(b.kind === 'group') ||
          a.box.width * a.box.height - b.box.width * b.box.height,
      )[0] ?? null
  );
}
export function chooseEntity(e: Entity): SubjectChoice {
  return {
    id: createId(),
    ids: e.kind === 'group' ? e.members : [e.id],
    kind: e.kind,
    count: e.count,
  };
}
export function chooseRegion(box: Box): SubjectChoice {
  return { id: createId(), ids: [], kind: 'region', count: 1, region: box };
}
export function resolveSubject(
  choice: SubjectChoice,
  entities: Entity[],
  regionLost = false,
): ResolvedSubject {
  if (!choice) {
    const group = entities.find((e) => e.kind === 'group');
    const human = entities
      .filter((e) => e.kind === 'person')
      .sort(
        (a, b) =>
          b.score * Math.sqrt(b.box.width * b.box.height) -
          a.score * Math.sqrt(a.box.width * a.box.height),
      )[0];
    return {
      entity:
        group ??
        human ??
        [...entities].sort(
          (a, b) =>
            b.score * Math.sqrt(b.box.width * b.box.height) -
            a.score * Math.sqrt(a.box.width * a.box.height),
        )[0] ??
        null,
      lost: false,
      choice: null,
    };
  }
  if (choice.kind === 'region' && choice.region)
    return {
      entity: regionLost
        ? null
        : {
            id: choice.id,
            kind: 'region',
            label: 'Vùng đã khoanh',
            box: choice.region,
            extent: 'region',
            score: 1,
            members: [],
            count: 1,
          },
      lost: regionLost,
      choice,
    };
  const found = choice.ids
    .map((id) => entities.find((e) => e.id === id))
    .filter((e): e is Entity => !!e);
  if (found.length !== choice.ids.length || !found.length)
    return { entity: null, lost: true, choice };
  if (choice.kind !== 'group') return { entity: found[0], lost: false, choice };
  return {
    entity: {
      ...found[0],
      id: choice.id,
      kind: 'group',
      label: `Nhóm ${found.length} người`,
      box: unionBox(found.map((e) => e.box)),
      members: choice.ids,
      count: found.length,
      extent: found.every((e) => e.extent === 'face') ? 'face' : 'body',
    },
    lost: false,
    choice,
  };
}
export function regionFromPoints(a: { x: number; y: number }, b: { x: number; y: number }): Box {
  const x = Math.min(0.97, Math.max(0, Math.min(a.x, b.x))),
    y = Math.min(0.97, Math.max(0, Math.min(a.y, b.y)));
  return {
    x,
    y,
    width: Math.max(0.03, Math.min(1, Math.max(a.x, b.x)) - x),
    height: Math.max(0.03, Math.min(1, Math.max(a.y, b.y)) - y),
  };
}
export function adviseEntity(
  selected: ResolvedSubject,
  entities: Entity[],
  sample: LiveSample,
  options: AdviseOptions = {},
) {
  if (selected.lost) return null;
  const subject = selected.entity;
  if (!subject) return adviseScene([], sample, null, options);
  const list =
    subject.kind === 'group' ? entities.filter((e) => subject.members.includes(e.id)) : [subject];
  const dets: SightDetection[] = list.map((e) => ({
    kind: e.kind === 'person' ? (e.extent === 'face' ? 'face' : 'person') : 'object',
    label: e.label,
    score: Math.max(0.6, e.score),
    box: e.box,
    anchor: e.anchor,
    look: e.look,
  }));
  const advice = adviseScene(dets, sample, null, options);
  if (subject.kind === 'region')
    advice.reason =
      'Đây là vùng bạn khoanh, chưa phải vật thể được model xác nhận. Gemini có thể xem và tư vấn thêm.';
  return advice;
}
