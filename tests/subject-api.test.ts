import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app';
import { analysisSchema, requestSchema } from '../shared/schema';
import type { Provider } from '../server/gemini';
const box = { x: 0.2, y: 0.2, width: 0.6, height: 0.5 };
const context = {
  tag: 'f63af888-2e7f-4cb3-88bf-c0fe5ff17fc2',
  source: 'camera',
  subject: {
    kind: 'group',
    count: 2,
    selected: true,
    extent: 'body',
    box,
    members: [
      { x: 0.2, y: 0.2, width: 0.2, height: 0.5 },
      { x: 0.6, y: 0.2, width: 0.2, height: 0.5 },
    ],
  },
  zoom: { supported: true, min: 1, max: 3, current: 1.5 },
};
const body = {
  frameId: 'dd8a46f6-f94f-44d3-b721-dc6e35c1cdf5',
  mode: 'auto',
  preset: 'auto',
  mimeType: 'image/jpeg',
  width: 32,
  height: 24,
  imageBase64: readFileSync(new URL('./fixtures/frame.jpg', import.meta.url)).toString('base64'),
  context,
};
const value = {
  status: 'ok',
  sceneMatch: true,
  assessment: 'improve',
  summary: 'Cả nhóm rõ.',
  primaryTip: {
    actor: 'photographer',
    action: 'step_back',
    instruction: 'Mở rộng khung quanh cả nhóm.',
    reason: 'Giữ người ở mép.',
  },
  extraTips: [],
  overlay: null,
  composition: { kind: 'cross', reason: 'Cân hai người.', alternatives: ['thirds'] },
  framing: {
    action: 'zoom_out',
    amount: 'slight',
    instruction: 'Thử zoom ra nhẹ để giữ cả nhóm.',
    reason: 'Chừa khoảng trống ở mép.',
  },
  subjectAssessment: { kind: 'group', count: 2 },
  principles: ['subject', 'background'],
};
describe('Gemini theo chủ thể được chọn và zoom', () => {
  it('chuyển đúng vị trí nhóm/zoom đến provider và gắn contextTag cho kết quả', async () => {
    const p = vi.fn<Provider>(async () => value),
      app = createApp({
        provider: p,
        config: { key: '', model: 'test', timeout: 1000, limit: 60, origin: '', proxy: 0 },
        dist: '/no-test-dist',
      });
    const r = await request(app).post('/api/analyze').send(body).expect(200);
    expect(p.mock.calls[0][0].context).toEqual(context);
    expect(r.body.contextTag).toBe(context.tag);
    expect(r.body.analysis.framing.action).toBe('zoom_out');
  });
  it('từ chối vùng ngoài ảnh và zoom không thuộc khả năng đã khai báo', () => {
    expect(
      requestSchema.safeParse({
        ...body,
        context: { ...context, subject: { ...context.subject, box: { ...box, x: 0.8 } } },
      }).success,
    ).toBe(false);
    expect(
      requestSchema.safeParse({
        ...body,
        context: { ...context, zoom: { ...context.zoom, current: 4 } },
      }).success,
    ).toBe(false);
    expect(
      requestSchema.safeParse({
        ...body,
        context: { ...context, subject: { ...context.subject, members: [{ ...box, y: 0.9 }] } },
      }).success,
    ).toBe(false);
  });
  it('vùng khoanh được truyền là chưa xác định, không giả nhãn người', () => {
    const r = requestSchema.parse({
      ...body,
      context: {
        ...context,
        subject: { ...context.subject, kind: 'unknown', extent: 'region', count: 1, members: [] },
      },
    });
    expect(r.context?.subject?.kind).toBe('unknown');
    expect(r.context?.subject?.extent).toBe('region');
  });
  it('không nhận lời khuyên zoom/loại chủ thể hoặc nguồn nguyên tắc bịa', () => {
    expect(analysisSchema.safeParse(value).success).toBe(true);
    expect(
      analysisSchema.safeParse({ ...value, subjectAssessment: { kind: 'group', count: 1 } })
        .success,
    ).toBe(false);
    expect(analysisSchema.safeParse({ ...value, principles: ['invented_rule'] }).success).toBe(
      false,
    );
    expect(
      analysisSchema.safeParse({
        ...value,
        status: 'needs_input',
        assessment: 'unclear',
        primaryTip: null,
        composition: null,
      }).success,
    ).toBe(false);
  });
  it('nhận client cũ không có context và phản hồi cũ không có framing', () => {
    const { context: _, ...legacy } = body;
    expect(requestSchema.safeParse(legacy).success).toBe(true);
    const { framing: __, subjectAssessment: ___, principles: ____, ...old } = value;
    expect(analysisSchema.parse(old).framing).toBeNull();
  });
});
