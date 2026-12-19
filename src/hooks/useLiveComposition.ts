import { useEffect, useRef, useState, type RefObject } from 'react';
import type { AnalysisResult, AnalyzeContext } from '../../shared/schema';
import { cropRect, ratios, type Ratio } from '../lib/geometry';
import { analysisFrame, type SourceImage } from '../lib/images';
import { frameDistance, inspectPixels, LiveBudget, type LiveSample } from '../lib/live';
import type { useAnalysis } from './useAnalysis';

const budget = new LiveBudget();
type Options = {
  videoRef: RefObject<HTMLVideoElement | null>;
  source: SourceImage | null;
  ready: boolean;
  ratio: Ratio;
  mirror: boolean;
  enabled: boolean;
  online: boolean;
  configured: boolean | null;
  interval: number;
  paused: boolean;
  ai: ReturnType<typeof useAnalysis>;
  contextKey?: string;
  getContext?: () => AnalyzeContext | undefined;
  subjectLost?: boolean;
};
export function useLiveComposition(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [sample, setSample] = useState<LiveSample | null>(null);
  const [cloudResult, setCloudResult] = useState<AnalysisResult | null>(null);
  const [phase, setPhase] = useState<
    'local' | 'steady' | 'thinking' | 'watching' | 'cooldown' | 'blocked'
  >('local');
  const [remaining, setRemaining] = useState(0);
  const aspect = ratios[options.ratio];
  useEffect(() => {
    let disposed = false,
      inFlight = false,
      previous: Uint8Array | undefined;
    let baseline: Uint8Array | null = null,
      latestSample: LiveSample | null = null;
    let sentAt = 0,
      settled = 0,
      changed = 0,
      resultAt = 0;
    let accepted: LiveSample | null = null,
      candidate = '',
      candidateCount = 0;
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = Math.max(32, Math.round(96 / ratios[options.ratio]));
    const ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false });
    setSample(null);
    setCloudResult(null);
    setPhase('local');
    const resetCloud = () => {
      baseline = null;
      changed = 0;
      resultAt = 0;
      setCloudResult(null);
      latest.current.ai.reset();
    };
    const suspend = () => {
      if (document.hidden) {
        resetCloud();
        previous = undefined;
        settled = 0;
      }
    };
    document.addEventListener('visibilitychange', suspend);
    const tick = async () => {
      let ownsRequest = false;
      const o = latest.current;
      if (disposed || document.hidden || !o.ready || o.paused || o.subjectLost || !ctx) return;
      const source = o.source?.image ?? o.videoRef.current;
      if (!source) return;
      const w = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
      const h = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
      if (!w || !h) return;
      try {
        const c = cropRect(w, h, ratios[o.ratio]);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (o.mirror && !o.source) {
          ctx.translate(canvas.width, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(source, c.sx, c.sy, c.sw, c.sh, 0, 0, canvas.width, canvas.height);
        ctx.restore();
        const current = inspectPixels(
          ctx.getImageData(0, 0, canvas.width, canvas.height).data,
          canvas.width,
          canvas.height,
          previous,
        );
        previous = current.signature;
        latestSample = current;
        if (candidate === current.suggested) candidateCount++;
        else {
          candidate = current.suggested;
          candidateCount = 1;
        }
        if (!accepted || candidateCount >= 3) accepted = current;
        setSample({ ...current, suggested: accepted.suggested, reason: accepted.reason });
        settled = current.motion < 0.09 && current.usable ? settled + 1 : 0;
        const now = Date.now();
        if (baseline && frameDistance(current.signature, baseline) > 0.15) changed++;
        else changed = 0;
        if (changed >= 2 || (resultAt && now - resultAt > 45000)) resetCloud();
        if (!o.enabled || o.source || !o.online || o.configured !== true) {
          if (!o.source && (inFlight || resultAt)) resetCloud();
          setPhase('local');
          return;
        }
        setRemaining(Math.max(0, Math.ceil((budget.nextAt - now) / 1000)));
        if (budget.blocked) {
          setPhase('blocked');
          return;
        }
        if (inFlight || o.ai.busy) {
          setPhase('thinking');
          return;
        }
        if (!budget.canSend(now)) {
          setPhase(budget.failures ? 'cooldown' : 'watching');
          return;
        }
        if (settled < 2) {
          setPhase('steady');
          return;
        }
        // Unchanged views do not consume an API call every interval.
        if (
          baseline &&
          frameDistance(current.signature, baseline) < 0.025 &&
          now - sentAt < 45000
        ) {
          setPhase('watching');
          return;
        }
        inFlight = true;
        ownsRequest = true;
        baseline = current.signature.slice();
        sentAt = now;
        budget.begin(now, o.interval);
        setPhase('thinking');
        const frame = analysisFrame(source, o.ratio, o.source ? false : o.mirror);
        const sentSignature = baseline;
        const outcome = await o.ai.analyze(frame, 'auto', 'auto', o.getContext?.());
        if (disposed) return;
        if (outcome.failure) {
          budget.fail(Date.now(), outcome.failure.code, outcome.failure.retryAfterMs);
          setPhase(budget.blocked ? 'blocked' : 'cooldown');
        } else if (outcome.result) {
          budget.success();
          // A cloud result belongs to its captured view, never to a newly panned scene.
          if (
            latestSample &&
            baseline === sentSignature &&
            frameDistance(latestSample.signature, sentSignature) <= 0.15
          ) {
            setCloudResult(outcome.result);
            resultAt = Date.now();
            setPhase('watching');
          } else {
            baseline = null;
            latest.current.ai.reset();
          }
        }
      } catch {
        /* A not-yet-decoded camera frame can be skipped without an API call. */
      } finally {
        if (ownsRequest) inFlight = false;
      }
    };
    const timer = window.setInterval(() => void tick(), 250);
    void tick();
    return () => {
      disposed = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', suspend);
      latest.current.ai.reset();
    };
  }, [
    options.ready,
    options.source?.url,
    options.ratio,
    aspect,
    options.mirror,
    options.contextKey,
  ]);
  return { sample, cloudResult, phase, remaining };
}
