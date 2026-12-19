import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { requestSchema, analysisSchema } from '../shared/schema';
import { validImage } from './image-validation';
import { geminiProvider, type Provider } from './gemini';
export type Config = {
  key: string;
  model: string;
  timeout: number;
  limit: number;
  origin: string;
  proxy: number;
};
export function configFromEnv(): Config {
  const n = (v: string | undefined, d: number, min: number, max: number) =>
    Math.max(min, Math.min(max, Number(v) || d));
  return {
    key: process.env.GEMINI_API_KEY?.trim() ?? '',
    model: process.env.GEMINI_MODEL?.trim() || 'gemini-3.1-flash-lite',
    timeout: n(process.env.AI_TIMEOUT_MS, 25000, 1000, 60000),
    limit: n(process.env.AI_RATE_LIMIT, 6, 1, 60),
    origin: process.env.APP_ORIGIN?.replace(/\/$/, '') ?? '',
    proxy: n(process.env.TRUST_PROXY_HOPS, 0, 0, 5),
  };
}
export function createApp(options: { config?: Config; provider?: Provider; dist?: string } = {}) {
  const config = options.config ?? configFromEnv(),
    app = express();
  app.disable('x-powered-by');
  if (config.proxy) app.set('trust proxy', config.proxy);
  app.use(
    helmet({
      crossOriginEmbedderPolicy: false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'blob:', 'data:'],
          mediaSrc: ["'self'", 'blob:'],
          connectSrc: ["'self'"],
          workerSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
        },
      },
    }),
  );
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.get('/api/health', (_req, res) =>
    res.json({
      status: 'ok',
      aiConfigured: !!config.key,
      version: '1.3.0',
      autoIntervalMs: Math.max(12000, Math.ceil(60000 / config.limit) + 1000),
    }),
  );
  app.use('/api', (req, res, next) => {
    const origin = req.get('origin');
    let same = false;
    try {
      same = !!origin && new URL(origin).host === req.get('host');
    } catch {}
    const dev =
      process.env.NODE_ENV !== 'production' &&
      /^https?:\/\/(localhost|127\.0\.0\.1):5173$/.test(origin ?? '');
    if (origin && !same && origin !== config.origin && !dev) {
      res.status(403).json({
        error: { code: 'ORIGIN_DENIED', message: 'Hãy mở ứng dụng từ địa chỉ chính thức.' },
      });
      return;
    }
    next();
  });
  app.use(express.json({ limit: '2mb' }));
  const limiter = rateLimit({
    windowMs: 60000,
    limit: config.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMIT',
        retryAfterSeconds: 65,
        message: 'Anh/chị đang phân tích hơi nhanh. Hãy đợi khoảng một phút rồi thử lại.',
      },
    },
  });
  const provider = options.provider ?? geminiProvider(config.key, config.model, config.timeout);
  app.post('/api/analyze', limiter, async (req, res) => {
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success || !validImage(parsed.data)) {
      res.status(400).json({
        error: {
          code: 'INVALID_IMAGE',
          message: 'Khung hình chưa hợp lệ. Hãy chụp hoặc chọn ảnh khác.',
        },
      });
      return;
    }
    if (!config.key && !options.provider) {
      res.status(503).json({
        error: {
          code: 'AI_NOT_CONFIGURED',
          message: 'Tính năng AI chưa sẵn sàng. Anh/chị vẫn có thể chụp và tải ảnh bình thường.',
        },
      });
      return;
    }
    const control = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      control.abort();
    }, config.timeout);
    const close = () => {
      if (!res.writableEnded) control.abort();
    };
    res.on('close', close);
    try {
      const abort = new Promise<never>((_, reject) =>
        control.signal.addEventListener('abort', () => reject(new Error('Aborted')), {
          once: true,
        }),
      );
      const raw = await Promise.race([provider(parsed.data, control.signal), abort]);
      const value = analysisSchema.safeParse(raw);
      if (!value.success) {
        res.status(502).json({
          error: {
            code: 'AI_INVALID_RESPONSE',
            message: 'AI chưa đưa được gợi ý rõ ràng. Hãy thử phân tích lại.',
          },
        });
        return;
      }
      if (!res.destroyed)
        res.json({
          frameId: parsed.data.frameId,
          contextTag: parsed.data.context?.tag ?? null,
          analyzedAt: new Date().toISOString(),
          analysis: value.data,
        });
    } catch (e) {
      if (res.destroyed) return;
      const status = Number(
        (e as { status?: number; code?: number }).status ?? (e as { code?: number }).code,
      );
      if (timedOut)
        res.status(504).json({
          error: {
            code: 'AI_TIMEOUT',
            message: 'AI phản hồi lâu hơn dự kiến. Hãy kiểm tra kết nối và thử lại.',
          },
        });
      else if (status === 429)
        res
          .status(429)
          .set('Retry-After', '65')
          .json({
            error: {
              code: 'AI_QUOTA',
              retryAfterSeconds: 65,
              message:
                'Dịch vụ AI đã chạm hạn mức. Hãy thử lại sau; camera vẫn hoạt động bình thường.',
            },
          });
      else if ([400, 401, 403, 404].includes(status))
        res.status(503).json({
          error: {
            code: 'AI_UNAVAILABLE',
            message: 'Dịch vụ AI hiện chưa khả dụng. Anh/chị có thể tiếp tục chụp ảnh.',
          },
        });
      else
        res.status(502).json({
          error: {
            code: 'AI_PROVIDER_ERROR',
            message: 'Chưa kết nối được với AI. Hãy thử lại sau một lát.',
          },
        });
    } finally {
      clearTimeout(timer);
      res.off('close', close);
    }
  });
  app.use('/api', (_req, res) =>
    res
      .status(404)
      .json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy chức năng này.' } }),
  );
  const dist = options.dist ?? path.resolve('dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(
      express.static(dist, {
        setHeaders: (res, file) => {
          if (/(?:sw\.js|index\.html|webmanifest)$/.test(file))
            res.setHeader('Cache-Control', 'no-cache');
        },
      }),
    );
    app.get(/.*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  const errors: ErrorRequestHandler = (e, _req, res, _next) =>
    res.status(e?.type === 'entity.too.large' ? 413 : 400).json({
      error: {
        code: e?.type === 'entity.too.large' ? 'IMAGE_TOO_LARGE' : 'BAD_REQUEST',
        message:
          e?.type === 'entity.too.large'
            ? 'Ảnh gửi lên quá lớn. Hãy chọn ảnh nhỏ hơn.'
            : 'Dữ liệu chưa hợp lệ. Hãy tải lại trang.',
      },
    });
  app.use(errors);
  return app;
}
