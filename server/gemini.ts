import { GoogleGenAI } from '@google/genai';
import { geminiSchema, presetOptions, type AnalyzeRequest } from '../shared/schema';
import { SYSTEM } from './prompt';
export type Provider = (request: AnalyzeRequest, signal: AbortSignal) => Promise<unknown>;
export function geminiProvider(key: string, model: string, timeout: number): Provider {
  let ai: GoogleGenAI | undefined;
  return async (r, signal) => {
    ai ??= new GoogleGenAI({ apiKey: key });
    const preset = presetOptions[r.mode].find((p) => p.value === r.preset)!.label;
    const result = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Chế độ: ${r.mode === 'portrait' ? 'Chụp người' : 'Phong cảnh'}. Kiểu ảnh: ${preset}. Ảnh ${r.width}x${r.height}. Hãy hướng dẫn cho khung hình này.`,
            },
            { inlineData: { mimeType: r.mimeType, data: r.imageBase64 } },
          ],
        },
      ],
      config: {
        systemInstruction: SYSTEM,
        responseMimeType: 'application/json',
        responseJsonSchema: geminiSchema,
        temperature: 0.3,
        maxOutputTokens: 2048,
        abortSignal: signal,
        httpOptions: { timeout, retryOptions: { attempts: 1 } },
      },
    });
    if (!result.text?.trim()) throw new Error('Empty AI response');
    return JSON.parse(result.text);
  };
}
