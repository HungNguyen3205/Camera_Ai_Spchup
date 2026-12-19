export type ZoomState = {
  supported: boolean;
  min: number;
  max: number;
  step: number;
  value: number;
  busy: boolean;
  error: string;
};
export const noZoom: ZoomState = {
  supported: false,
  min: 1,
  max: 1,
  step: 0.1,
  value: 1,
  busy: false,
  error: '',
};
export function readZoom(track: MediaStreamTrack): ZoomState {
  try {
    const cap = track.getCapabilities?.() as MediaTrackCapabilities & {
      zoom?: { min: number; max: number; step?: number };
    };
    const z = cap?.zoom;
    if (!z || !Number.isFinite(z.min) || !Number.isFinite(z.max) || z.min <= 0 || z.max <= z.min)
      return { ...noZoom };
    const current = (track.getSettings() as MediaTrackSettings & { zoom?: number }).zoom;
    if (!Number.isFinite(current)) return { ...noZoom };
    return {
      supported: true,
      min: z.min,
      max: z.max,
      step: z.step && z.step > 0 ? z.step : 0.1,
      value: Math.max(z.min, Math.min(z.max, current!)),
      busy: false,
      error: '',
    };
  } catch {
    return { ...noZoom };
  }
}
export function clampZoom(value: number, range: Pick<ZoomState, 'min' | 'max' | 'step'>) {
  if (!Number.isFinite(value)) return range.min;
  return Number(
    Math.max(
      range.min,
      Math.min(range.max, range.min + Math.round((value - range.min) / range.step) * range.step),
    ).toFixed(4),
  );
}
export function zoomStops(z: ZoomState) {
  return [
    ...new Set(
      [z.min, 1, 2, 3, 5, z.max]
        .filter((v) => v >= z.min && v <= z.max)
        .map((v) => clampZoom(v, z)),
    ),
  ].slice(0, 6);
}
