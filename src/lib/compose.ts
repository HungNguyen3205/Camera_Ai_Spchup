import type { CompositionId } from '../../shared/compositions';
import type { SceneFeatures } from './scene';

export type Point = { x: number; y: number };
/** Which coordinates of the target matter: a horizon only has a height. */
export type Axis = 'both' | 'x' | 'y';
export type SceneKind = 'people' | 'objects' | 'geometry';
export type ComposeContext = {
  scene: SceneKind;
  /** The point to place: eyes, group centre, object centre, salient spot or horizon. */
  anchor: Point | null;
  axis: Axis;
  /** Number of people in the subject (0 for objects). */
  people: number;
  /** Subject box height (0..1), to tell a close-up from a wide shot. */
  size: number;
  /** -1..1, where the face turns on screen; positive is toward the right. */
  look: number;
  features: SceneFeatures | undefined;
  /** The overlay is mirrored left↔right. */
  flipped: boolean;
  /** Frame width / height, for the golden-triangle feet. */
  aspect: number;
  previousTarget?: Point | null;
};
export type Recommendation = { kind: CompositionId; reason: string };
export type Placement = {
  target: Point;
  axis: Axis;
  /** What the user is asked to place, in Vietnamese. */
  name: string;
  /** Why this position looks good, in plain words. */
  why: string;
};

const PHI = 0.382;
const nearest = (p: Point, list: Point[], previous?: Point | null): Point => {
  const sorted = [...list].sort(
    (a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y),
  );
  // Hysteresis: keep the previous point unless another is clearly closer.
  if (previous) {
    const prev = list.find(
      (q) => Math.abs(q.x - previous.x) < 1e-6 && Math.abs(q.y - previous.y) < 1e-6,
    );
    if (
      prev &&
      Math.hypot(prev.x - p.x, prev.y - p.y) <
        Math.hypot(sorted[0].x - p.x, sorted[0].y - p.y) + 0.08
    )
      return prev;
  }
  return sorted[0];
};
/** Points of the golden spiral drawn by the overlay, in a w×h box. */
export function spiralPoints(w: number, h: number) {
  const pts = Array.from({ length: 181 }, (_, i) => {
    const t = -Math.PI * 4 + (i * Math.PI * 4) / 180;
    const r = Math.pow((1 + Math.sqrt(5)) / 2, t / (Math.PI / 2));
    return { x: r * Math.cos(t), y: r * Math.sin(t) };
  });
  const xs = pts.map((p) => p.x),
    ys = pts.map((p) => p.y);
  const minX = Math.min(...xs),
    minY = Math.min(...ys);
  const scale = Math.min(
    (w * 0.88) / (Math.max(...xs) - minX),
    (h * 0.88) / (Math.max(...ys) - minY),
  );
  const offsetX = (w - (Math.max(...xs) - minX) * scale) / 2;
  const offsetY = (h - (Math.max(...ys) - minY) * scale) / 2;
  const map = (p: Point) => ({
    x: offsetX + (p.x - minX) * scale,
    y: offsetY + (p.y - minY) * scale,
  });
  // The spiral winds in toward its eye at the origin.
  return { points: pts.map(map), eye: map({ x: 0, y: 0 }) };
}
const mirror = (p: Point, flipped: boolean) => (flipped ? { x: 1 - p.x, y: p.y } : p);

/** Rank compositions for what the camera sees, best first, with a short reason each. */
export function recommend(ctx: ComposeContext): Recommendation[] {
  const f = ctx.features;
  const out: Recommendation[] = [];
  const add = (kind: CompositionId, reason: string) => {
    if (!out.some((r) => r.kind === kind)) out.push({ kind, reason });
  };
  if (ctx.scene === 'people') {
    if (ctx.people >= 3) {
      add('pyramid', 'Xếp nhóm thành tam giác: người cao hoặc đứng giữa, hai bên thấp dần.');
      add('cross', 'Đặt cả nhóm vào giữa, hai bên chừa khoảng trống bằng nhau.');
    } else if (ctx.people === 2) {
      add('cross', 'Hai người cân ở giữa khung, mắt ngang đường 1/3 trên.');
      add(
        'diagonal',
        'Cho hai người đứng lệch nhau theo đường chéo, một gần một xa: có chiều sâu.',
      );
    } else {
      add(
        'thirds',
        Math.abs(ctx.look) > 0.2
          ? 'Mặt đang nghiêng: đặt người lệch một bên, chừa khoảng trống phía trước mặt.'
          : 'Đặt mắt trên đường 1/3 phía trên, người lệch một bên cho ảnh thoáng.',
      );
      if (ctx.size > 0.35)
        add('golden_spiral', 'Chân dung cận: đặt mắt ở tâm xoắn ốc để ánh nhìn hút vào.');
    }
    if (f?.vanish)
      add('radial', 'Các đường đang hội tụ phía sau: đứng trước điểm hội tụ để ảnh sâu hơn.');
    if (f?.framed) add('frame', 'Có cửa/tán cây ở viền: dùng làm khung bao quanh người.');
    add('thirds', 'Đặt mắt trên đường 1/3 phía trên, người lệch một bên.');
    add('golden_spiral', 'Đặt mắt ở tâm xoắn ốc để ánh nhìn hút vào.');
    return out.slice(0, 4);
  }
  if (f?.vanish) add('radial', 'Các đường đang hội tụ: dùng chúng dẫn mắt vào sâu trong ảnh.');
  if (f?.diagonal)
    add('diagonal', 'Có đường chạy chéo: đặt chủ thể trên đường chéo để ảnh động và sâu hơn.');
  if (f?.horizon && ctx.scene === 'geometry')
    add(
      'thirds',
      f.calmSky
        ? 'Có đường chân trời, trời ít chi tiết: để chân trời ở 1/3 trên, ưu tiên mặt đất.'
        : 'Có đường chân trời, trời đẹp: để chân trời ở 1/3 dưới, ưu tiên bầu trời.',
    );
  if (f?.framed) add('frame', 'Chi tiết ở viền ảnh có thể làm khung bao quanh điểm nhấn.');
  if ((f?.symmetry ?? 0) > 0.62) add('cross', 'Cảnh gần đối xứng: đặt trục đối xứng vào giữa.');
  if (f?.diagonal)
    add('golden_triangle', 'Đường chéo cùng tam giác vàng: đặt chủ thể ở điểm giao.');
  add(
    'thirds',
    ctx.scene === 'objects'
      ? 'Đặt vật lệch một bên, khoảng trống còn lại giúp ảnh thoáng và có điểm nhấn.'
      : 'Đặt điểm nổi bật ở một giao điểm 1/3.',
  );
  add('golden_spiral', 'Đặt điểm nhấn ở tâm xoắn ốc, phần còn lại dẫn mắt vào.');
  add('golden_rectangle', 'Cân điểm nhấn với khoảng trống theo tỉ lệ vàng.');
  return out.slice(0, 4);
}

/** Where the anchor should sit for a composition. Every pattern has a measurable point. */
export function placementFor(kind: CompositionId, ctx: ComposeContext): Placement | null {
  const a = ctx.anchor;
  if (!a) return null;
  const people = ctx.scene === 'people';
  const name =
    ctx.axis === 'y'
      ? 'đường chân trời'
      : people
        ? ctx.people >= 2
          ? 'nhóm'
          : 'mắt'
        : ctx.scene === 'objects'
          ? 'chủ thể'
          : 'điểm nổi bật';
  const fl = ctx.flipped;
  const prev = ctx.previousTarget;
  if (ctx.axis === 'y') {
    // A horizon only has a height: put it on a line of the chosen pattern.
    const golden =
      kind === 'golden_spiral' || kind === 'golden_rectangle' || kind === 'golden_triangle';
    const central = ['cross', 'radial', 'circle', 'frame', 'pyramid'].includes(kind);
    const calm = !!ctx.features?.calmSky;
    const y = central ? 0.5 : golden ? (calm ? PHI : 1 - PHI) : calm ? 1 / 3 : 2 / 3;
    return {
      target: { x: 0.5, y },
      axis: 'y',
      name,
      why: central
        ? 'Chân trời ở giữa hợp với cảnh đối xứng như mặt nước phản chiếu.'
        : y < 0.5
          ? 'Chân trời cao hơn giữa: mặt đất có nhiều chi tiết hơn bầu trời.'
          : 'Chân trời thấp hơn giữa: dành nhiều chỗ cho bầu trời.',
    };
  }
  const place = (target: Point, why: string, axis: Axis = ctx.axis): Placement => ({
    target,
    axis,
    name,
    why,
  });
  switch (kind) {
    case 'thirds': {
      if (people && ctx.people >= 2)
        return place(
          nearest(
            a,
            [
              { x: 1 / 3, y: 1 / 3 },
              { x: 2 / 3, y: 1 / 3 },
            ],
            prev,
          ),
          'Nhóm lệch một bên, mắt ngang đường 1/3 trên.',
        );
      if (people) {
        const x =
          ctx.look > 0.2
            ? 1 / 3
            : ctx.look < -0.2
              ? 2 / 3
              : nearest(
                  a,
                  [
                    { x: 1 / 3, y: 1 / 3 },
                    { x: 2 / 3, y: 1 / 3 },
                  ],
                  prev,
                ).x;
        return place(
          { x, y: 1 / 3 },
          Math.abs(ctx.look) > 0.2
            ? 'Chừa khoảng trống phía trước mặt, ảnh tự nhiên và có hướng nhìn.'
            : 'Mắt ở đường 1/3 trên là vị trí người xem nhìn vào đầu tiên.',
        );
      }
      return place(
        nearest(
          a,
          [
            { x: 1 / 3, y: 1 / 3 },
            { x: 2 / 3, y: 1 / 3 },
            { x: 1 / 3, y: 2 / 3 },
            { x: 2 / 3, y: 2 / 3 },
          ],
          prev,
        ),
        'Lệch khỏi tâm một chút, phần trống còn lại làm chủ thể nổi bật.',
      );
    }
    case 'golden_spiral': {
      const eye = spiralPoints(ctx.aspect, 1).eye;
      return place(
        mirror({ x: eye.x / ctx.aspect, y: eye.y }, fl),
        'Tâm xoắn ốc là nơi mắt người xem dừng lại sau khi đi theo đường cong.',
        'both',
      );
    }
    case 'golden_rectangle':
      return place(
        nearest(
          a,
          [
            { x: PHI, y: PHI },
            { x: 1 - PHI, y: PHI },
            { x: PHI, y: 1 - PHI },
            { x: 1 - PHI, y: 1 - PHI },
          ],
          prev,
        ),
        'Tỉ lệ vàng cho cảm giác cân mà không cứng như đặt chính giữa.',
        'both',
      );
    case 'golden_triangle': {
      const w = ctx.aspect,
        h = 1,
        d = w * w + h * h;
      const feet = [
        { x: (h * h) / d, y: (w * w) / d },
        { x: (w * w) / d, y: (h * h) / d },
      ].map((p) => mirror(p, fl));
      return place(
        nearest(a, feet, prev),
        'Điểm giao của tam giác vàng là nơi mạnh nhất của đường chéo.',
        'both',
      );
    }
    case 'diagonal': {
      const pts = fl
        ? [
            { x: 1 / 3, y: 1 / 3 },
            { x: 2 / 3, y: 2 / 3 },
          ]
        : [
            { x: 1 / 3, y: 2 / 3 },
            { x: 2 / 3, y: 1 / 3 },
          ];
      return place(
        nearest(a, pts, prev),
        'Nằm trên đường chéo, ảnh có hướng chuyển động và chiều sâu.',
        'both',
      );
    }
    case 'pyramid':
      return place(
        { x: 0.5, y: people ? 0.45 : 0.55 },
        'Tam giác vững ở giữa khung, đáy rộng cho cảm giác chắc chắn.',
        'both',
      );
    case 'l_shape':
      return place(
        mirror({ x: 0.6, y: 0.55 }, fl),
        'Chủ thể nằm trong góc chữ L, được đường đứng và đường ngang ôm lấy.',
        'both',
      );
    case 's_curve':
      return place(
        mirror({ x: 0.66, y: 0.28 }, fl),
        'Chủ thể ở cuối đường cong, mắt đi theo chữ S rồi dừng lại.',
        'both',
      );
    case 'radial':
    case 'circle':
    case 'frame':
    case 'cross':
      return place(
        { x: 0.5, y: people ? 0.4 : 0.5 },
        kind === 'radial'
          ? 'Ở nơi các đường hội tụ, ảnh có chiều sâu và mắt bị hút vào.'
          : kind === 'frame'
            ? 'Ở giữa khung bao, viền xung quanh dẫn mắt vào chủ thể.'
            : 'Ở chính giữa, hai bên cân bằng nhau.',
        'both',
      );
  }
}

/** One plain tip for depth, shown once the frame is placed. */
export function depthTip(ctx: ComposeContext): string {
  const f = ctx.features;
  if (ctx.scene === 'people') {
    if (ctx.people === 2)
      return 'Cho hai người đứng lệch nhau, một gần một xa, ảnh sẽ có chiều sâu.';
    if (ctx.people >= 3)
      return 'Xếp người thành hai hàng hoặc lệch nhau thay vì đứng thẳng một hàng.';
    if (f?.vanish) return 'Đường nét phía sau đang hội tụ, giữ chúng trong khung để ảnh sâu hơn.';
    return ctx.size > 0.35
      ? 'Bảo người xoay nhẹ vai 30–45° về một bên, mặt hướng về máy: ảnh có khối hơn.'
      : 'Để người đứng cách phông nền vài bước, nền sẽ mờ và ảnh có chiều sâu.';
  }
  if (ctx.scene === 'objects')
    return 'Hạ máy ngang tầm vật và chụp chéo khoảng 45° để thấy cả mặt bên, ảnh có khối.';
  if (f?.vanish) return 'Đường dẫn đang hội tụ, giữ điểm hội tụ trong khung để tạo chiều sâu.';
  if (f && f.foreground < 1.2)
    return 'Hạ máy thấp và đưa một vật gần (đá, hoa, lan can) vào mép dưới để tạo tiền cảnh.';
  return 'Tiền cảnh, trung cảnh và hậu cảnh đều có chi tiết sẽ làm ảnh sâu hơn.';
}
