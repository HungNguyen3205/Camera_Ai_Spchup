import { useCallback, useEffect, useRef, useState } from 'react';
import {
  responseSchema,
  isCurrentResult,
  type AnalysisResult,
  type Mode,
  type Preset,
} from '../../shared/schema';
import type { Frame } from '../lib/images';
export function useAnalysis() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [result, setResult] = useState<AnalysisResult | null>(null),
    [frame, setFrame] = useState<Frame | null>(null);
  const version = useRef(0),
    pending = useRef<AbortController | null>(null);
  const reset = useCallback(() => {
    version.current++;
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setError('');
    setResult(null);
    setFrame(null);
  }, []);
  const analyze = useCallback(async (f: Frame, mode: Mode, preset: Preset) => {
    if (pending.current) return;
    const current = ++version.current,
      controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    setResult(null);
    setFrame(f);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 35000);
    try {
      const r = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          frameId: f.frameId,
          mode,
          preset,
          imageBase64: f.imageBase64,
          mimeType: 'image/jpeg',
          width: f.width,
          height: f.height,
        }),
      });
      const body = await r.json().catch(() => null);
      if (!r.ok) throw new Error(body?.error?.message ?? 'Chưa kết nối được với AI.');
      const p = responseSchema.safeParse(body);
      if (!p.success) throw new Error('Gợi ý trả về chưa rõ ràng. Hãy thử lại.');
      if (isCurrentResult(f.frameId, p.data.frameId, current, version.current))
        setResult({ ...p.data.analysis, frameId: p.data.frameId, analyzedAt: p.data.analyzedAt });
    } catch (e) {
      if (current !== version.current) return;
      if (timedOut) setError('AI phản hồi hơi lâu. Hãy kiểm tra kết nối rồi thử lại.');
      else if ((e as { name?: string }).name !== 'AbortError')
        setError(
          e instanceof TypeError
            ? 'Chưa có kết nối mạng. Hãy thử lại khi mạng ổn định.'
            : e instanceof Error
              ? e.message
              : 'Chưa phân tích được ảnh.',
        );
    } finally {
      clearTimeout(timer);
      if (current === version.current) {
        pending.current = null;
        setBusy(false);
      }
    }
  }, []);
  useEffect(
    () => () => {
      version.current++;
      pending.current?.abort();
    },
    [],
  );
  return { busy, error, result, frame, reset, analyze };
}
