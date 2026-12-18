/// <reference lib="webworker" />
import {
  FaceDetector,
  ObjectDetector,
  FilesetResolver,
  type Detection,
} from '@mediapipe/tasks-vision';
import { inspectPixels } from '../lib/live';
import { normalizedBox, type SightDetection } from '../lib/vision';

const scope = self as unknown as DedicatedWorkerGlobalScope;
let faces: FaceDetector | null = null,
  objects: ObjectDetector | null = null;
let previous: Uint8Array | undefined;
let canvas: OffscreenCanvas | null = null;
let previousSize = '';
let initializing: Promise<void> | null = null;
const assets = new URL('/vision/mp-1.4.0-v1/', scope.location.origin).href;
async function initialize() {
  const files = await FilesetResolver.forVisionTasks(assets.replace(/\/$/, ''), true);
  faces = await FaceDetector.createFromOptions(files, {
    baseOptions: { modelAssetPath: assets + 'face.tflite', delegate: 'CPU' },
    runningMode: 'VIDEO',
    minDetectionConfidence: 0.6,
  });
  // MediaPipe 1.4.0 clears its module factory after a task is created. A distinct
  // module URL registers the factory again for the second task in this worker.
  const objectFiles = { ...files, wasmLoaderPath: files.wasmLoaderPath + '?task=objects' };
  objects = await ObjectDetector.createFromOptions(objectFiles, {
    baseOptions: { modelAssetPath: assets + 'objects.tflite', delegate: 'CPU' },
    runningMode: 'VIDEO',
    scoreThreshold: 0.55,
    maxResults: 5,
  });
  scope.postMessage({ type: 'ready' });
}
function mapDetection(d: Detection, w: number, h: number, face: boolean): SightDetection | null {
  if (!d.boundingBox || !d.categories.length) return null;
  const label = d.categories[0].categoryName;
  const box = normalizedBox(d.boundingBox, w, h);
  const eyes = face && d.keypoints.length >= 2 ? d.keypoints.slice(0, 2) : null;
  return {
    kind: face ? 'face' : label === 'person' ? 'person' : 'object',
    label: face ? 'face' : label,
    score: d.categories[0].score,
    box,
    anchor: eyes ? { x: (eyes[0].x + eyes[1].x) / 2, y: (eyes[0].y + eyes[1].y) / 2 } : undefined,
  };
}
scope.onmessage = async (event: MessageEvent) => {
  const data = event.data;
  if (data.type === 'init') {
    initializing ??= initialize();
    try {
      await initializing;
    } catch (error) {
      faces?.close();
      objects?.close();
      faces = objects = null;
      scope.postMessage({
        type: 'error',
        message: error instanceof Error ? error.message.slice(0, 400) : 'Initialization failed',
      });
    }
    return;
  }
  if (data.type !== 'frame') return;
  const bitmap = data.bitmap as ImageBitmap;
  try {
    if (!faces || !objects) throw new Error('Not ready');
    const start = performance.now(),
      w = bitmap.width,
      h = bitmap.height;
    const foundFaces = faces.detectForVideo(bitmap, data.timestamp).detections;
    const foundObjects = foundFaces.length
      ? []
      : objects.detectForVideo(bitmap, data.timestamp).detections;
    const detections = [
      ...foundFaces.map((d) => mapDetection(d, w, h, true)),
      ...foundObjects.map((d) => mapDetection(d, w, h, false)),
    ].filter((d): d is SightDetection => !!d);
    const smallH = Math.round((96 * h) / w),
      size = `96x${smallH}`;
    if (!canvas || size !== previousSize) {
      canvas = new OffscreenCanvas(96, smallH);
      previous = undefined;
      previousSize = size;
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0, 96, smallH);
    const sample = inspectPixels(ctx.getImageData(0, 0, 96, smallH).data, 96, smallH, previous);
    previous = sample.signature.slice();
    scope.postMessage(
      {
        type: 'result',
        id: data.id,
        capturedAt: data.capturedAt,
        inferenceMs: performance.now() - start,
        detections,
        sample,
      },
      [sample.signature.buffer],
    );
  } catch {
    scope.postMessage({ type: 'frame-error', id: data.id });
  } finally {
    bitmap.close();
  }
};
