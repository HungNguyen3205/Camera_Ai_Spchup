import { useCallback, useEffect, useRef, useState } from 'react';
import {
  responseSchema,
  isCurrentResult,
  type AnalysisResult,
  type Mode,
  type Preset,
  type AnalyzeContext,
} from '../../shared/schema';
import type { Frame } from '../lib/images';
export type AnalysisOutcome = {
  result?: AnalysisResult;
  failure?: { code: string; retryAfterMs: number };
  canceled?: boolean;
};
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
  const analyze = useCallback(
    async (
      f: Frame,
      mode: Mode,
      preset: Preset,
      context?: AnalyzeContext,
    ): Promise<AnalysisOutcome> => {
      if (pending.current) return { canceled: true };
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
            ...(context ? { context } : {}),
          }),
        });
        const body = await r.json().catch(() => null);
        if (!r.ok)
          throw Object.assign(new Error(body?.error?.message ?? 'Chưa kết nối được với AI.'), {
            code: body?.error?.code ?? 'NETWORK_ERROR',
            retryAfterMs: Math.min(
              300000,
              Math.max(
                0,
                Number(body?.error?.retryAfterSeconds ?? r.headers.get('Retry-After')) || 0,
              ) * 1000,
            ),
          });
        const p = responseSchema.safeParse(body);
        if (!p.success) throw new Error('Gợi ý trả về chưa rõ ràng. Hãy thử lại.');
        if (context && p.data.contextTag !== context.tag) return { canceled: true };
        if (isCurrentResult(f.frameId, p.data.frameId, current, version.current)) {
          const result = {
            ...p.data.analysis,
            frameId: p.data.frameId,
            analyzedAt: p.data.analyzedAt,
          };
          setResult(result);
          return { result };
        }
        return { canceled: true };
      } catch (e) {
        if (current !== version.current) return { canceled: true };
        if (timedOut) setError('AI phản hồi hơi lâu. Hãy kiểm tra kết nối rồi thử lại.');
        else if ((e as { name?: string }).name !== 'AbortError')
          setError(
            e instanceof TypeError
              ? 'Chưa có kết nối mạng. Hãy thử lại khi mạng ổn định.'
              : e instanceof Error
                ? e.message
                : 'Chưa phân tích được ảnh.',
          );
        return {
          failure: {
            code: timedOut ? 'AI_TIMEOUT' : ((e as { code?: string })?.code ?? 'NETWORK_ERROR'),
            retryAfterMs: (e as { retryAfterMs?: number })?.retryAfterMs ?? 0,
          },
        };
      } finally {
        clearTimeout(timer);
        if (current === version.current) {
          pending.current = null;
          setBusy(false);
        }
      }
    },
    [],
  );
  useEffect(
    () => () => {
      version.current++;
      pending.current?.abort();
    },
    [],
  );
  return { busy, error, result, frame, reset, analyze };
}
