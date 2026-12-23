import { useEffect, useRef, useState, type RefObject } from 'react';
import { cropRect, ratios, type Ratio } from '../lib/geometry';
import type { SourceImage } from '../lib/images';
import { inspectPixels, frameDistance } from '../lib/live';
import { adviseScene, smoothSubject, type InstantAdvice, type SightResult } from '../lib/vision';
import { acquireVision, resetVision } from '../lib/vision-client';

type Options = {
  videoRef: RefObject<HTMLVideoElement | null>;
  source: SourceImage | null;
  ready: boolean;
  mirror: boolean;
  ratio: Ratio;
  paused: boolean;
  contextKey?: string;
};
export function useInstantVision(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [advice, setAdvice] = useState<InstantAdvice | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const [latency, setLatency] = useState<number | null>(null);
  const [retry, setRetry] = useState(0);
  const [sight, setSight] = useState<SightResult | null>(null);
  const aspect = ratios[options.ratio];
  useEffect(() => {
    setAdvice(null);
    setSight(null);
    setLatency(null);
    if (!options.ready) return;
    if (!window.Worker || !window.OffscreenCanvas || !window.createImageBitmap) {
      setStatus('fallback');
      return;
    }
    let disposed = false,
      timer = 0,
      running = false,
      failures = 0;
    let previous: InstantAdvice | null = null;
    let mean = navigator.hardwareConcurrency < 4 ? 150 : 70;
    const { client, release } = acquireVision();
    const canvas = document.createElement('canvas');
    const thumb = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    const tc = thumb.getContext('2d', { alpha: false, willReadFrequently: true });
    const draw = (small: boolean) => {
      const o = latest.current,
        source = o.source?.image ?? o.videoRef.current;
      if (!source || !ctx || !tc) return null;
      const w = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
      const h = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
      if (!w || !h) return null;
      const c = cropRect(w, h, ratios[o.ratio]);
      const target = small ? thumb : canvas,
        context = small ? tc : ctx;
      const max = small ? 96 : 384;
      const tw = Math.round(max * Math.min(1, ratios[o.ratio]));
      const th = Math.round(tw / ratios[o.ratio]);
      // Worker and current-view signatures use exactly 96 pixels in width.
      const width = small ? 96 : tw,
        height = small ? Math.round(96 / ratios[o.ratio]) : th;
      if (target.width !== width || target.height !== height) {
        target.width = width;
        target.height = height;
      }
      context.save();
      try {
        context.setTransform(1, 0, 0, 1, 0, 0);
        if (o.mirror && !o.source) {
          context.translate(width, 0);
          context.scale(-1, 1);
        }
        context.drawImage(source, c.sx, c.sy, c.sw, c.sh, 0, 0, width, height);
      } finally {
        context.restore();
      }
      return small
        ? inspectPixels(
            context.getImageData(0, 0, width, height).data,
            width,
            height,
            undefined,
            false,
          )
        : true;
    };
    const schedule = (delay: number) => {
      if (!disposed) timer = window.setTimeout(() => void tick(), delay);
    };
    const hide = () => {
      if (document.hidden) {
        previous = null;
        setAdvice(null);
        setSight(null);
      }
    };
    document.addEventListener('visibilitychange', hide);
    const tick = async () => {
      const o = latest.current;
      if (disposed) return;
      if (document.hidden || o.paused || !o.ready || client.busy()) {
        schedule(125);
        return;
      }
      if (running) return;
      running = true;
      const started = performance.now();
      try {
        if (!draw(false)) {
          schedule(150);
          return;
        }
        const capturedAt = performance.now();
        const bitmap = await createImageBitmap(canvas);
        if (disposed) {
          bitmap.close();
          return;
        }
        const result = await client.infer(bitmap, capturedAt);
        if (disposed || document.hidden) return;
        if (!result) {
          if (++failures >= 3) {
            setStatus('fallback');
            setAdvice(null);
            return;
          }
        } else {
          failures = 0;
          const now = draw(true);
          if (
            !now ||
            typeof now === 'boolean' ||
            performance.now() - result.capturedAt > 1200 ||
            frameDistance(now.signature, result.sample.signature) > 0.2
          ) {
            previous = null;
            setAdvice(null);
            setSight(null);
          } else {
            const next = adviseScene(result.detections, result.sample, previous?.target);
            if (next.subject)
              next.subject = smoothSubject(
                next.subject,
                previous?.subject ?? null,
                result.sample.motion,
              );
            previous = next;
            setSight(result);
            setAdvice(next);
            setStatus('ready');
            setLatency(Math.round(performance.now() - result.capturedAt));
          }
          mean = mean * 0.65 + result.inferenceMs * 0.35;
        }
      } catch {
        if (!disposed && ++failures >= 3) {
          setStatus('fallback');
          setAdvice(null);
          return;
        }
      } finally {
        running = false;
      }
      if (!o.source)
        schedule(
          Math.max(0, Math.min(750, Math.max(125, mean * 1.8)) - (performance.now() - started)),
        );
    };
    setStatus('loading');
    void client
      .ready()
      .then(() => {
        if (!disposed) {
          setStatus('ready');
          void tick();
        }
      })
      .catch(() => {
        if (!disposed) setStatus('fallback');
      });
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', hide);
      release();
    };
  }, [
    options.ready,
    options.ratio,
    aspect,
    options.mirror,
    options.source?.url,
    options.contextKey,
    retry,
  ]);
  return {
    advice,
    status,
    latency,
    sight,
    retry: () => {
      resetVision();
      setRetry((n) => n + 1);
    },
  };
}
