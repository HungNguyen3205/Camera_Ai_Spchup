import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

// Models are downloaded at build time, never with user photos or credentials.
const root = 'public/vision/mp-1.4.0-v1';
await fs.mkdir(root, { recursive: true });
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const models = [
  {
    file: 'face.tflite',
    hash: 'b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f',
    url: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
  },
  {
    file: 'objects.tflite',
    hash: '0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb',
    url: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite',
  },
];
for (const model of models) {
  const dest = path.join(root, model.file);
  const existing = await fs.readFile(dest).catch(() => null);
  if (existing && sha(existing) === model.hash) continue;
  let bytes;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(model.url, { signal: AbortSignal.timeout(45000) });
      if (!r.ok) throw new Error(`Model HTTP ${r.status}`);
      bytes = Buffer.from(await r.arrayBuffer());
      if (sha(bytes) !== model.hash) throw new Error('Model checksum mismatch');
      break;
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  await fs.writeFile(dest, bytes);
}
for (const file of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) {
  await fs.copyFile(
    path.join('node_modules/@mediapipe/tasks-vision/wasm', file),
    path.join(root, file),
  );
}
console.info(
  'AI tại máy: MediaPipe 1.4.0, 2 model đã kiểm tra SHA-256; tài nguyên phục vụ cùng origin.',
);
