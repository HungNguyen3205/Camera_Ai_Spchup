import type { CompositionId } from '../../shared/compositions';
import { compositions } from '../../shared/compositions';

function spiralPath(w: number, h: number) {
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
  return pts
    .map(
      (p, i) =>
        `${i ? 'L' : 'M'}${(offsetX + (p.x - minX) * scale).toFixed(2)},${(offsetY + (p.y - minY) * scale).toFixed(2)}`,
    )
    .join(' ');
}
export function CompositionOverlay({
  kind,
  ratio = 4 / 3,
  flipped = false,
  preview = false,
  aligned = false,
}: {
  kind: CompositionId;
  ratio?: number;
  flipped?: boolean;
  preview?: boolean;
  aligned?: boolean;
}) {
  const w = 1000,
    h = w / ratio,
    cx = w / 2,
    cy = h / 2;
  const line = (x1: number, y1: number, x2: number, y2: number, key?: number) => (
    <line key={key} x1={x1} y1={y1} x2={x2} y2={y2} pathLength={1} />
  );
  const phi = (1 + Math.sqrt(5)) / 2;
  const rw = Math.min(w * 0.8, h * 0.8 * phi),
    rh = rw / phi;
  return (
    <svg
      className={`composition-overlay ${preview ? 'composition-preview' : ''} ${aligned ? 'is-aligned' : ''}`}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
      role={preview ? undefined : 'img'}
      aria-hidden={preview || undefined}
      aria-label={preview ? undefined : `Đường bố cục: ${compositions[kind].name}`}
      data-composition={kind}
    >
      <g
        key={kind}
        className="composition-strokes"
        transform={flipped ? `translate(${w},0) scale(-1,1)` : undefined}
      >
        {kind === 'thirds' && (
          <>
            {[1, 2].map((n) => line((w * n) / 3, 0, (w * n) / 3, h, n))}
            {[1, 2].map((n) => line(0, (h * n) / 3, w, (h * n) / 3, n + 2))}
            {[1, 2].flatMap((x) =>
              [1, 2].map((y) => (
                <circle
                  className="guide-point"
                  key={`${x}-${y}`}
                  cx={(w * x) / 3}
                  cy={(h * y) / 3}
                  r={preview ? 12 : 7}
                />
              )),
            )}
          </>
        )}
        {kind === 'golden_spiral' && <path d={spiralPath(w, h)} pathLength={1} />}
        {kind === 'diagonal' && (
          <>
            {line(0, h, w, 0)}
            <path
              className="guide-secondary"
              d={`M0 ${h * 0.72} L${w * 0.72} 0 M${w * 0.28} ${h} L${w} ${h * 0.28}`}
            />
          </>
        )}
        {kind === 'pyramid' && (
          <path
            d={`M${w * 0.12} ${h * 0.85} L${cx} ${h * 0.13} L${w * 0.88} ${h * 0.85} Z`}
            pathLength={1}
          />
        )}
        {kind === 's_curve' && (
          <path
            d={`M${w * 0.22} ${h * 0.95} C${w * 1.3} ${h * 0.5},${-w * 0.3} ${h * 0.52},${w * 0.78} ${h * 0.05}`}
            pathLength={1}
          />
        )}
        {kind === 'l_shape' && (
          <path d={`M${w * 0.24} ${h * 0.07} V${h * 0.78} H${w * 0.94}`} pathLength={1} />
        )}
        {kind === 'radial' &&
          Array.from({ length: 12 }, (_, i) => {
            const a = (i * Math.PI) / 6;
            return line(cx, cy, cx + Math.cos(a) * w, cy + Math.sin(a) * h, i);
          })}
        {kind === 'frame' && (
          <>
            <path
              d={`M${w * 0.17} ${h * 0.9} V${h * 0.4} C${w * 0.17} ${-h * 0.02},${w * 0.83} ${-h * 0.02},${w * 0.83} ${h * 0.4} V${h * 0.9} Z`}
              pathLength={1}
            />
            <path
              className="guide-secondary"
              d={`M${w * 0.08} ${h * 0.97} V${h * 0.35} Q${cx} ${-h * 0.2} ${w * 0.92} ${h * 0.35} V${h * 0.97}`}
            />
          </>
        )}
        {kind === 'golden_triangle' && (
          <>
            {line(0, h, w, 0)}
            {line(0, 0, (w * h * h) / (w * w + h * h), (h * w * w) / (w * w + h * h))}
            {line(w, h, (w * w * w) / (w * w + h * h), (h * h * h) / (w * w + h * h))}
          </>
        )}
        {kind === 'circle' && <circle cx={cx} cy={cy} r={Math.min(w, h) * 0.37} pathLength={1} />}
        {kind === 'golden_rectangle' && (
          <>
            <rect x={cx - rw / 2} y={cy - rh / 2} width={rw} height={rh} pathLength={1} />
            {line(cx - rw / 2 + rh, cy - rh / 2, cx - rw / 2 + rh, cy + rh / 2)}
            {line(cx - rw / 2 + rh, cy - rh / 2 + (rw - rh), cx + rw / 2, cy - rh / 2 + (rw - rh))}
          </>
        )}
        {kind === 'cross' && (
          <>
            {line(cx, h * 0.05, cx, h * 0.95)}
            {line(w * 0.05, cy, w * 0.95, cy)}
          </>
        )}
      </g>
    </svg>
  );
}
