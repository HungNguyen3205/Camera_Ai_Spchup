import { readFileSync } from 'node:fs';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp, type Config } from '../server/app';
import type { Provider } from '../server/gemini';
import { jpegSize } from '../server/image-validation';
const photo = readFileSync(new URL('./fixtures/frame.jpg', import.meta.url));
const config: Config = {
  key: '',
  model: 'test-model',
  timeout: 1000,
  limit: 60,
  origin: '',
  proxy: 0,
};
const body = {
  frameId: 'dd8a46f6-f94f-44d3-b721-dc6e35c1cdf5',
  mode: 'landscape',
  preset: 'nature',
  imageBase64: photo.toString('base64'),
  mimeType: 'image/jpeg',
  width: 32,
  height: 24,
};
const value = {
  status: 'ok',
  sceneMatch: true,
  summary: 'Bố cục thoáng.',
  assessment: 'good',
  primaryTip: {
    actor: 'photographer',
    action: 'hold',
    instruction: 'Giữ khung hình này và thử chụp.',
    reason: 'Chủ thể rõ.',
  },
  extraTips: [],
  overlay: { type: 'horizon', x: 0.5, y: 0.4 },
};
const app = (provider?: Provider, extra: Partial<Config> = {}) =>
  createApp({ config: { ...config, ...extra }, provider, dist: '/nonexistent-test-dist' });
describe('API, provider giả lập không tiêu quota', () => {
  it('đọc đúng JPEG, không nhận dữ liệu giả', () => {
    expect(jpegSize(photo)).toEqual({ width: 32, height: 24 });
    expect(() => jpegSize(new Uint8Array([1, 2, 3]))).toThrow();
  });
  it('gửi đúng ảnh đến provider, server gắn frameId và thời gian', async () => {
    const p = vi.fn<Provider>(async () => value),
      r = await request(app(p)).post('/api/analyze').send(body).expect(200);
    expect(p).toHaveBeenCalledOnce();
    expect(p.mock.calls[0][0]).toMatchObject(body);
    expect(r.body.frameId).toBe(body.frameId);
    expect(Date.parse(r.body.analyzedAt)).not.toBeNaN();
    expect(r.headers['cache-control']).toBe('no-store');
  });
  it('không làm giả AI khi thiếu key', async () => {
    const a = app(),
      r = await request(a).post('/api/analyze').send(body).expect(503);
    expect(r.body.error.code).toBe('AI_NOT_CONFIGURED');
    expect(r.body.analysis).toBeUndefined();
    expect((await request(a).get('/api/health')).body.aiConfigured).toBe(false);
  });
  it('không gửi ảnh sai kích thước, dữ liệu giả, preset không tồn tại đến model', async () => {
    const p = vi.fn<Provider>(async () => value),
      a = app(p);
    await request(a)
      .post('/api/analyze')
      .send({ ...body, width: 40 })
      .expect(400);
    await request(a)
      .post('/api/analyze')
      .send({ ...body, imageBase64: Buffer.from('not an image at all').toString('base64') })
      .expect(400);
    await request(a)
      .post('/api/analyze')
      .send({ ...body, preset: 'invalid-preset' })
      .expect(400);
    expect(p).not.toHaveBeenCalled();
  });
  it('tự nhận cảnh và không chặn khi sở thích chụp khác ảnh', async () => {
    const p = vi.fn<Provider>(async () => ({
      ...value,
      composition: {
        kind: 'diagonal',
        reason: 'Đường nét chéo dẫn mắt.',
        alternatives: ['thirds'],
      },
    }));
    const a = app(p);
    await request(a)
      .post('/api/analyze')
      .send({ ...body, mode: 'auto', preset: 'auto' })
      .expect(200);
    const r = await request(a)
      .post('/api/analyze')
      .send({ ...body, mode: 'portrait', preset: 'nature' })
      .expect(200);
    expect(r.body.analysis.composition.kind).toBe('diagonal');
    expect(p).toHaveBeenCalledTimes(2);
  });
  it('cấp nhịp tự phân tích phù hợp giới hạn server và thời gian nghỉ khi hết quota', async () => {
    const a = app(async () => value, { limit: 2 });
    const h = await request(a).get('/api/health').expect(200);
    expect(h.body.autoIntervalMs).toBe(31000);
    await request(a).post('/api/analyze').send(body).expect(200);
    await request(a).post('/api/analyze').send(body).expect(200);
    const r = await request(a).post('/api/analyze').send(body).expect(429);
    expect(r.body.error.retryAfterSeconds).toBeGreaterThanOrEqual(60);
  });
  it('chặn origin khác, JSON lỗi và request quá lớn', async () => {
    const a = app(async () => value);
    await request(a)
      .post('/api/analyze')
      .set('Origin', 'https://another.example')
      .send(body)
      .expect(403);
    await request(a)
      .post('/api/analyze')
      .set('Content-Type', 'application/json')
      .send('{broken')
      .expect(400);
    await request(a)
      .post('/api/analyze')
      .send({ x: 'a'.repeat(2100000) })
      .expect(413);
  });
  it('giới hạn tần suất trước khi tiêu quota', async () => {
    const p = vi.fn<Provider>(async () => value),
      a = app(p, { limit: 1 });
    await request(a).post('/api/analyze').send(body).expect(200);
    const r = await request(a).post('/api/analyze').send(body).expect(429);
    expect(r.body.error.code).toBe('RATE_LIMIT');
    expect(p).toHaveBeenCalledOnce();
  });
  it('xử lý quota và cấu hình sai, không lộ lỗi nội bộ', async () => {
    let r = await request(
      app(async () => {
        throw Object.assign(new Error('private-key'), { status: 429 });
      }),
    )
      .post('/api/analyze')
      .send(body)
      .expect(429);
    expect(r.body.error.code).toBe('AI_QUOTA');
    r = await request(
      app(async () => {
        throw Object.assign(new Error('private-key'), { status: 403 });
      }),
    )
      .post('/api/analyze')
      .send(body)
      .expect(503);
    expect(JSON.stringify(r.body)).not.toContain('private-key');
  });
  it('từ chối phản hồi sai schema', async () => {
    const r = await request(
      app(async () => ({ ...value, overlay: { type: 'horizon', x: -2, y: 0.5 } })),
    )
      .post('/api/analyze')
      .send(body)
      .expect(502);
    expect(r.body.error.code).toBe('AI_INVALID_RESPONSE');
  });
  it('timeout giải phóng yêu cầu provider treo', async () => {
    const r = await request(app(async () => new Promise(() => {}), { timeout: 30 }))
      .post('/api/analyze')
      .send(body)
      .expect(504);
    expect(r.body.error.code).toBe('AI_TIMEOUT');
  });
});
