/**
 * Cheap scene structure read from the small luminance/colour thumbnail (about
 * 96 px wide). These are composition cues, not semantic understanding: where
 * the eye is drawn, whether a horizon crosses the frame, whether lines converge
 * (depth), lean diagonally, mirror each other, or frame the middle.
 *
 * All coordinates are 0..1 in displayed space (the thumbnail is already
 * cropped and mirrored like the viewfinder).
 */
export type SceneFeatures = {
  /** The most eye-catching area by local tone/colour contrast and detail. */
  focus: { x: number; y: number; strength: number } | null;
  /** A strong near-horizontal edge spanning most of the width. */
  horizon: { y: number; strength: number } | null;
  /** Where leading lines converge inside the frame: a depth cue. */
  vanish: { x: number; y: number; strength: number } | null;
  /** Dominant diagonal lines: 1 rises left→right, -1 falls left→right. */
  diagonal: { dir: 1 | -1; strength: number } | null;
  /** 0..1, left/right mirror similarity. */
  symmetry: number;
  /** Detail clusters at the edges around a calmer middle. */
  framed: boolean;
  /** Above the horizon (or the upper part) is calmer than below. */
  calmSky: boolean;
  /** Bottom-third detail relative to the top third; > 1.4 suggests a foreground. */
  foreground: number;
};

const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));

/**
 * A ragged sky/land line (mountains, trees, roofs): the height where the tone
 * above differs most from the tone below, agreeing on both halves of the frame.
 */
function skyline(gray: Uint8Array, w: number, h: number): SceneFeatures['horizon'] {
  const split = (x0: number, x1: number) => {
    const rows = new Float64Array(h);
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let x = x0; x < x1; x++) s += gray[y * w + x];
      rows[y] = s / (x1 - x0);
    }
    const prefix = new Float64Array(h + 1);
    for (let y = 0; y < h; y++) prefix[y + 1] = prefix[y] + rows[y];
    let best = 0,
      at = -1;
    for (let y = Math.round(h * 0.18); y <= Math.round(h * 0.82); y++) {
      const above = prefix[y] / y,
        below = (prefix[h] - prefix[y]) / (h - y);
      const d = Math.abs(above - below);
      if (d > best) {
        best = d;
        at = y;
      }
    }
    return { diff: best, y: at / h };
  };
  const l = split(0, Math.floor(w / 2)),
    r = split(Math.floor(w / 2), w);
  const diff = Math.min(l.diff, r.diff);
  if (diff < 38 || Math.abs(l.y - r.y) > 0.14) return null;
  return { y: (l.y + r.y) / 2, strength: clamp((diff - 38) / 80) * 0.6 };
}

export function analyzeScene(
  gray: Uint8Array,
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  contrast: number,
): SceneFeatures {
  const n = w * h;
  const gx = new Float32Array(n),
    gy = new Float32Array(n),
    mag = new Float32Array(n);
  let magSum = 0,
    magN = 0,
    diag = 0,
    energy = 0;
  let borderE = 0,
    borderN = 0,
    innerE = 0,
    innerN = 0;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const dx = gray[i + 1] - gray[i - 1],
        dy = gray[i + w] - gray[i - w];
      gx[i] = dx;
      gy[i] = dy;
      const m = Math.abs(dx) + Math.abs(dy);
      mag[i] = m;
      magSum += m;
      magN++;
      energy += dx * dx + dy * dy;
      diag += 2 * dx * dy;
      if (x < w * 0.16 || x > w * 0.84 || y < h * 0.16 || y > h * 0.84) {
        borderE += m;
        borderN++;
      } else {
        innerE += m;
        innerN++;
      }
    }
  const meanMag = magSum / Math.max(1, magN);
  const strong = Math.max(28, meanMag * 2.2);

  // Diagonal lean: dx*dy > 0 means gradients point down-right, so edges rise left→right.
  const diagRatio = energy > 0 ? diag / energy : 0;
  const diagonal =
    contrast > 0.025 && Math.abs(diagRatio) > 0.3
      ? { dir: (diagRatio > 0 ? 1 : -1) as 1 | -1, strength: clamp(Math.abs(diagRatio)) }
      : null;

  const framed =
    contrast > 0.025 && borderE / Math.max(1, borderN) > (1.8 * innerE) / Math.max(1, innerN);

  // Horizon: a band of rows where most columns hold a strong, mostly horizontal edge.
  let horizon: SceneFeatures['horizon'] = null;
  {
    let best = 0,
      bestY = -1;
    for (let y = Math.round(h * 0.12); y < Math.round(h * 0.88); y++) {
      let hits = 0;
      for (let x = 1; x < w - 1; x++) {
        let found = false;
        for (let k = -1; k <= 1 && !found; k++) {
          const yy = y + k;
          if (yy < 1 || yy >= h - 1) continue;
          const i = yy * w + x;
          if (Math.abs(gy[i]) > strong && Math.abs(gy[i]) > 2 * Math.abs(gx[i])) found = true;
        }
        if (found) hits++;
      }
      const span = hits / Math.max(1, w - 2);
      if (span > best) {
        best = span;
        bestY = y;
      }
    }
    if (best > 0.62 && bestY > 0) horizon = { y: bestY / h, strength: clamp(best) };
    else horizon = skyline(gray, w, h);
  }

  // Vanishing point: each strong slanted edge casts its line across a coarse grid.
  let vanish: SceneFeatures['vanish'] = null;
  {
    const gw = 12,
      gh = Math.max(6, Math.round((12 * h) / w));
    const rising = new Float32Array(gw * gh),
      falling = new Float32Array(gw * gh);
    let lines = 0;
    const stepPx = Math.max(1, Math.min(w / gw, h / gh) / 2);
    // An edge does not vote near itself: the outline of one round object would
    // otherwise look like lines converging on it.
    const reach = 0.18 * Math.max(w, h);
    for (let y = 2; y < h - 2; y += 1)
      for (let x = 2; x < w - 2; x += 1) {
        const i = y * w + x;
        if (mag[i] < strong * 1.15) continue;
        // Line direction is perpendicular to the gradient.
        let lx = -gy[i],
          ly = gx[i];
        const len = Math.hypot(lx, ly);
        if (!len) continue;
        lx /= len;
        ly /= len;
        const angle = Math.abs((Math.atan2(ly, lx) * 180) / Math.PI) % 180;
        // Horizontal and vertical parallels do not converge in the frame.
        if (angle < 14 || angle > 166 || Math.abs(angle - 90) < 14) continue;
        const acc = lx * ly < 0 ? rising : falling; // y grows downward
        lines++;
        let last = -1;
        for (const sign of [1, -1])
          for (let t = sign === 1 ? 0 : stepPx; ; t += stepPx) {
            const px = x + sign * lx * t,
              py = y + sign * ly * t;
            if (px < 0 || py < 0 || px >= w || py >= h) break;
            if (t < reach) continue;
            const c = Math.floor((py / h) * gh) * gw + Math.floor((px / w) * gw);
            if (c !== last) {
              acc[c]++;
              last = c;
            }
          }
      }
    if (lines > 40) {
      let peak = 0,
        peakC = -1,
        total = 0;
      for (let c = 0; c < gw * gh; c++) {
        // Lines must arrive from both sides to count as convergence.
        const v = Math.min(rising[c], falling[c]) * 2;
        total += v;
        if (v > peak) {
          peak = v;
          peakC = c;
        }
      }
      const mean = total / (gw * gh);
      const share = peak / lines;
      if (peakC >= 0 && mean > 0 && peak / mean > 3 && share > 0.3) {
        const cx = peakC % gw,
          cy = Math.floor(peakC / gw);
        vanish = {
          x: (cx + 0.5) / gw,
          y: (cy + 0.5) / gh,
          strength: clamp(share),
        };
      }
    }
  }

  // Mirror symmetry around the vertical centre line.
  let symmetry = 0;
  {
    let diff = 0,
      dev = 0,
      mean = 0;
    for (let i = 0; i < n; i++) mean += gray[i];
    mean /= n;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const v = gray[y * w + x];
        dev += Math.abs(v - mean);
        if (x < w / 2) diff += 2 * Math.abs(v - gray[y * w + (w - 1 - x)]);
      }
    symmetry = dev > n * 6 ? clamp(1 - diff / (dev * 1.1)) : 0;
  }

  // Saliency: centre–surround contrast of tone and colour on a coarse grid,
  // plus local detail, with a mild centre bias.
  let focus: SceneFeatures['focus'] = null;
  {
    const cw = 8,
      ch = Math.max(6, Math.round((8 * h) / w));
    const cells = cw * ch;
    const L = new Float32Array(cells),
      A = new Float32Array(cells),
      B = new Float32Array(cells),
      E = new Float32Array(cells),
      N = new Float32Array(cells);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x,
          c =
            Math.min(ch - 1, Math.floor((y / h) * ch)) * cw +
            Math.min(cw - 1, Math.floor((x / w) * cw));
        const r = rgba[i * 4],
          g = rgba[i * 4 + 1],
          b = rgba[i * 4 + 2];
        L[c] += gray[i];
        A[c] += r - g;
        B[c] += (r + g) / 2 - b;
        E[c] += mag[i];
        N[c]++;
      }
    let eMean = 0;
    for (let c = 0; c < cells; c++) {
      const k = Math.max(1, N[c]);
      L[c] /= k;
      A[c] /= k;
      B[c] /= k;
      E[c] /= k;
      eMean += E[c];
    }
    eMean = Math.max(1, eMean / cells);
    const S = new Float32Array(cells);
    let sMean = 0;
    for (let cy = 0; cy < ch; cy++)
      for (let cx = 0; cx < cw; cx++) {
        let l = 0,
          a = 0,
          b = 0,
          k = 0;
        for (let oy = -2; oy <= 2; oy++)
          for (let ox = -2; ox <= 2; ox++) {
            if (!ox && !oy) continue;
            const x = cx + ox,
              y = cy + oy;
            if (x < 0 || y < 0 || x >= cw || y >= ch) continue;
            const c = y * cw + x;
            l += L[c];
            a += A[c];
            b += B[c];
            k++;
          }
        const c = cy * cw + cx;
        const tone = Math.abs(L[c] - l / k) / 40;
        const colour = Math.hypot(A[c] - a / k, B[c] - b / k) / 35;
        const detail = Math.min(2.5, E[c] / eMean) / 2.5;
        const dist = Math.hypot((cx + 0.5) / cw - 0.5, (cy + 0.5) / ch - 0.5);
        S[c] = (0.45 * tone + 0.35 * colour + 0.2 * detail) * (1 - 0.35 * dist);
        sMean += S[c];
      }
    sMean /= cells;
    let peak = 0,
      pc = 0;
    for (let c = 0; c < cells; c++)
      if (S[c] > peak) {
        peak = S[c];
        pc = c;
      }
    const px = pc % cw,
      py = Math.floor(pc / cw);
    let sx = 0,
      sy = 0,
      sw = 0;
    for (let oy = -1; oy <= 1; oy++)
      for (let ox = -1; ox <= 1; ox++) {
        const x = px + ox,
          y = py + oy;
        if (x < 0 || y < 0 || x >= cw || y >= ch) continue;
        const v = S[y * cw + x];
        if (v < peak * 0.6) continue;
        sx += ((x + 0.5) / cw) * v;
        sy += ((y + 0.5) / ch) * v;
        sw += v;
      }
    const strength = sMean > 0 ? peak / sMean : 0;
    if (contrast > 0.015 && strength > 1.9 && sw > 0)
      focus = { x: sx / sw, y: sy / sw, strength: clamp((strength - 1.9) / 2.5) };
  }

  // Detail above vs below decides where a horizon should sit.
  const bandE = (from: number, to: number) => {
    let s = 0,
      k = 0;
    for (let y = Math.max(1, Math.round(h * from)); y < Math.min(h - 1, Math.round(h * to)); y++)
      for (let x = 1; x < w - 1; x++) {
        s += mag[y * w + x];
        k++;
      }
    return s / Math.max(1, k);
  };
  const split = horizon?.y ?? 0.5;
  const above = bandE(0, split),
    below = bandE(split, 1);
  const foreground = bandE(2 / 3, 1) / Math.max(1, bandE(0, 1 / 3));
  return {
    focus,
    horizon,
    vanish,
    diagonal,
    symmetry,
    framed,
    calmSky: above < below * 0.8,
    foreground,
  };
}
