import { z } from 'zod';
import { compositionIds } from './compositions';
import { principleIds } from './photography';
export type Mode = 'auto' | 'portrait' | 'landscape';
export const presets = [
  'auto',
  'full-body',
  'portrait',
  'environmental',
  'nature',
  'coast',
  'city',
  'architecture',
] as const;
export type Preset = (typeof presets)[number];
export const presetOptions: Record<Mode, { value: Preset; label: string }[]> = {
  auto: [{ value: 'auto', label: 'Tự nhận người & cảnh' }],
  portrait: [
    { value: 'full-body', label: 'Toàn thân' },
    { value: 'portrait', label: 'Chân dung' },
    { value: 'environmental', label: 'Người cùng cảnh' },
  ],
  landscape: [
    { value: 'nature', label: 'Thiên nhiên' },
    { value: 'coast', label: 'Biển' },
    { value: 'city', label: 'Thành phố' },
    { value: 'architecture', label: 'Kiến trúc' },
  ],
};
export const actions = [
  'move_camera_left',
  'move_camera_right',
  'raise_camera',
  'lower_camera',
  'step_back',
  'step_closer',
  'level_camera',
  'adjust_pose',
  'adjust_light',
  'hold',
  'none',
] as const;
export const analysisSchema = z
  .object({
    status: z.enum(['ok', 'needs_input']),
    sceneMatch: z.boolean(),
    summary: z.string().trim().min(1).max(240),
    assessment: z.enum(['good', 'improve', 'unclear']),
    primaryTip: z
      .object({
        actor: z.enum(['photographer', 'subject']),
        action: z.enum(actions),
        instruction: z.string().trim().min(1).max(160),
        reason: z.string().trim().min(1).max(240),
      })
      .strict()
      .nullable(),
    extraTips: z.array(z.string().trim().min(1).max(180)).max(2),
    composition: z
      .object({
        kind: z.enum(compositionIds),
        reason: z.string().trim().min(1).max(240),
        alternatives: z.array(z.enum(compositionIds)).max(2),
      })
      .strict()
      .nullable()
      .optional()
      .default(null),
    framing: z
      .object({
        action: z.enum(['zoom_in', 'zoom_out', 'step_back', 'step_closer', 'hold', 'none']),
        amount: z.enum(['slight', 'moderate']),
        instruction: z.string().trim().min(1).max(180),
        reason: z.string().trim().min(1).max(240),
      })
      .strict()
      .nullable()
      .optional()
      .default(null),
    subjectAssessment: z
      .object({
        kind: z.enum(['person', 'object', 'group', 'unclear']),
        count: z.number().int().min(0).max(30),
      })
      .strict()
      .nullable()
      .optional()
      .default(null),
    principles: z
      .array(z.string().refine((v) => principleIds.includes(v as (typeof principleIds)[number])))
      .max(2)
      .optional()
      .default([]),
    overlay: z
      .object({
        type: z.enum(['subject_target', 'horizon']),
        x: z.number().min(0).max(1),
        y: z.number().min(0).max(1),
      })
      .strict()
      .nullable(),
  })
  .strict()
  .superRefine((r, c) => {
    if (r.status === 'ok' && !r.primaryTip)
      c.addIssue({ code: 'custom', message: 'Thiếu hướng dẫn chính.' });
    if (r.status === 'needs_input' && (r.assessment !== 'unclear' || r.overlay || r.composition))
      c.addIssue({ code: 'custom', message: 'Ảnh chưa rõ không được có tọa độ gợi ý.' });
    if (r.status === 'needs_input' && r.framing)
      c.addIssue({ code: 'custom', message: 'Ảnh chưa rõ không được gợi ý zoom.' });
    if (r.subjectAssessment) {
      const s = r.subjectAssessment;
      if (
        (s.kind === 'group' && s.count < 2) ||
        (['person', 'object'].includes(s.kind) && s.count !== 1) ||
        (s.kind === 'unclear' && s.count !== 0)
      )
        c.addIssue({ code: 'custom', message: 'Loại chủ thể và số lượng không khớp.' });
    }
  });
export type Analysis = z.infer<typeof analysisSchema>;
export type AnalysisResult = Analysis & { frameId: string; analyzedAt: string };
export const requestSchema = z
  .object({
    frameId: z.string().uuid(),
    mode: z.enum(['auto', 'portrait', 'landscape']),
    preset: z.enum(presets),
    imageBase64: z
      .string()
      .min(20)
      .max(1_400_000)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/),
    mimeType: z.literal('image/jpeg'),
    width: z.number().int().min(16).max(1024),
    height: z.number().int().min(16).max(1024),
    context: z
      .object({
        tag: z.string().uuid(),
        source: z.enum(['camera', 'image']),
        subject: z
          .object({
            kind: z.enum(['person', 'object', 'group', 'unknown']),
            count: z.number().int().min(1).max(30),
            selected: z.boolean(),
            extent: z.enum(['face', 'body', 'object', 'region']),
            box: z
              .object({
                x: z.number().min(0).max(1),
                y: z.number().min(0).max(1),
                width: z.number().positive().max(1),
                height: z.number().positive().max(1),
              })
              .strict(),
            members: z
              .array(
                z
                  .object({
                    x: z.number().min(0).max(1),
                    y: z.number().min(0).max(1),
                    width: z.number().positive().max(1),
                    height: z.number().positive().max(1),
                  })
                  .strict(),
              )
              .max(10),
          })
          .strict()
          .nullable(),
        zoom: z
          .object({
            supported: z.boolean(),
            min: z.number().positive().max(100),
            max: z.number().positive().max(100),
            current: z.number().positive().max(100),
          })
          .strict(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((r, c) => {
    if (r.imageBase64.length % 4)
      c.addIssue({ code: 'custom', message: 'Khung hình chưa hợp lệ.' });
    if (r.context) {
      const z = r.context.zoom,
        b = r.context.subject?.box;
      if (
        z.max < z.min ||
        z.current < z.min ||
        z.current > z.max ||
        (b && (b.x + b.width > 1.001 || b.y + b.height > 1.001))
      )
        c.addIssue({ code: 'custom', message: 'Thông tin chủ thể/zoom chưa hợp lệ.' });
      if (r.context.subject?.members.some((b) => b.x + b.width > 1.001 || b.y + b.height > 1.001))
        c.addIssue({ code: 'custom', message: 'Vùng nhóm nằm ngoài khung.' });
    }
  });
export type AnalyzeRequest = z.infer<typeof requestSchema>;
export type AnalyzeContext = NonNullable<AnalyzeRequest['context']>;
export const responseSchema = z
  .object({
    frameId: z.string().uuid(),
    analyzedAt: z.string().datetime(),
    contextTag: z.string().uuid().nullable().optional(),
    analysis: analysisSchema,
  })
  .strict();
export function isCurrentResult(
  expected: string,
  actual: string,
  version: number,
  current: number,
) {
  return expected === actual && version === current;
}
export const geminiSchema = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['ok', 'needs_input'] },
    sceneMatch: { type: 'boolean' },
    summary: { type: 'string' },
    assessment: { type: 'string', enum: ['good', 'improve', 'unclear'] },
    primaryTip: {
      anyOf: [
        {
          type: 'object',
          properties: {
            actor: { type: 'string', enum: ['photographer', 'subject'] },
            action: { type: 'string', enum: [...actions] },
            instruction: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['actor', 'action', 'instruction', 'reason'],
          additionalProperties: false,
        },
        { type: 'null' },
      ],
    },
    extraTips: { type: 'array', items: { type: 'string' }, maxItems: 2 },
    composition: {
      anyOf: [
        {
          type: 'object',
          properties: {
            kind: { type: 'string', enum: [...compositionIds] },
            reason: { type: 'string' },
            alternatives: {
              type: 'array',
              items: { type: 'string', enum: [...compositionIds] },
              maxItems: 2,
            },
          },
          required: ['kind', 'reason', 'alternatives'],
          additionalProperties: false,
        },
        { type: 'null' },
      ],
    },
    framing: {
      anyOf: [
        {
          type: 'object',
          properties: {
            action: {
              type: 'string',
              enum: ['zoom_in', 'zoom_out', 'step_back', 'step_closer', 'hold', 'none'],
            },
            amount: { type: 'string', enum: ['slight', 'moderate'] },
            instruction: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['action', 'amount', 'instruction', 'reason'],
          additionalProperties: false,
        },
        { type: 'null' },
      ],
    },
    subjectAssessment: {
      anyOf: [
        {
          type: 'object',
          properties: {
            kind: { type: 'string', enum: ['person', 'object', 'group', 'unclear'] },
            count: { type: 'integer', minimum: 0, maximum: 30 },
          },
          required: ['kind', 'count'],
          additionalProperties: false,
        },
        { type: 'null' },
      ],
    },
    principles: { type: 'array', items: { type: 'string', enum: principleIds }, maxItems: 2 },
    overlay: {
      anyOf: [
        {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['subject_target', 'horizon'] },
            x: { type: 'number', minimum: 0, maximum: 1 },
            y: { type: 'number', minimum: 0, maximum: 1 },
          },
          required: ['type', 'x', 'y'],
          additionalProperties: false,
        },
        { type: 'null' },
      ],
    },
  },
  required: [
    'status',
    'sceneMatch',
    'summary',
    'assessment',
    'primaryTip',
    'extraTips',
    'overlay',
    'composition',
    'framing',
    'subjectAssessment',
    'principles',
  ],
  additionalProperties: false,
};
