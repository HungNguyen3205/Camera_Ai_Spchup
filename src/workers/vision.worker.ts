/// <reference lib="webworker" />
import {
  FaceDetector,
  ObjectDetector,
  FilesetResolver,
  type Detection,
} from '@mediapipe/tasks-vision';
import { inspectPixels } from '../lib/live';
import { boxIou, normalizedBox, type SightDetection } from '../lib/vision';

const scope = self as unknown as DedicatedWorkerGlobalScope;
let faces: FaceDetector | null = null,
  objects: ObjectDetector | null = null;
let previous: Uint8Array | undefined;
let canvas: OffscreenCanvas | null = null;
let previousSize = '';
let initializing: Promise<void> | null = null;
let faceClock = 0;
let faceTile: OffscreenCanvas | null = null;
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
    maxResults: 8,
  });
  scope.postMessage({ type: 'ready' });
}
function mapDetection(d: Detection, w: number, h: number, face: boolean): SightDetection | null {
  if (!d.boundingBox || !d.categories.length) return null;
  const label = d.categories[0].categoryName;
  const box = normalizedBox(d.boundingBox, w, h);
  const eyes = face && d.keypoints.length >= 2 ? d.keypoints.slice(0, 2) : null;
  // BlazeFace keypoints: right eye, left eye, nose tip, ... The nose sits off the
  // eye midpoint toward the side the face turns to, in displayed coordinates.
  const nose = face && d.keypoints.length >= 3 ? d.keypoints[2] : null;
  const eyeGap = eyes ? Math.abs(eyes[0].x - eyes[1].x) : 0;
  const look =
    eyes && nose && eyeGap > 0.002
      ? Math.max(-1, Math.min(1, ((nose.x - (eyes[0].x + eyes[1].x) / 2) / eyeGap) * 2.2))
      : undefined;
  return {
    kind: face ? 'face' : label === 'person' ? 'person' : 'object',
    label: face ? 'face' : label,
    score: d.categories[0].score,
    box,
    anchor: eyes ? { x: (eyes[0].x + eyes[1].x) / 2, y: (eyes[0].y + eyes[1].y) / 2 } : undefined,
    look,
  };
}
function detectFaces(bitmap: ImageBitmap, timestamp: number): SightDetection[] {
  const w = bitmap.width,
    h = bitmap.height;
  const stamp = () => (faceClock = Math.max(timestamp, faceClock + 1));
  const found = faces!
    .detectForVideo(bitmap, stamp())
    .detections.map((d) => mapDetection(d, w, h, true))
    .filter((d): d is SightDetection => !!d);
  // Square overlapping tiles preserve small faces on a tall/fullscreen frame.
  // Only the face detector is tiled; object coordinates remain on the full image.
  if (Math.max(w, h) / Math.min(w, h) > 1.2) {
    const side = Math.min(w, h),
      long = Math.max(w, h),
      vertical = h > w;
    if (!faceTile || faceTile.width !== side) faceTile = new OffscreenCanvas(side, side);
    const ctx = faceTile.getContext('2d')!;
    for (const start of [0, Math.round((long - side) / 2), long - side]) {
      const x = vertical ? 0 : start,
        y = vertical ? start : 0;
      ctx.drawImage(bitmap, x, y, side, side, 0, 0, side, side);
      for (const d of faces!.detectForVideo(faceTile, stamp()).detections) {
        const local = mapDetection(d, side, side, true);
        if (!local) continue;
        found.push({
          ...local,
          box: {
            x: (x + local.box.x * side) / w,
            y: (y + local.box.y * side) / h,
            width: (local.box.width * side) / w,
            height: (local.box.height * side) / h,
          },
          anchor: local.anchor
            ? { x: (x + local.anchor.x * side) / w, y: (y + local.anchor.y * side) / h }
            : undefined,
        });
      }
    }
  }
  const unique: SightDetection[] = [];
  for (const d of found.sort((a, b) => b.score - a.score))
    if (!unique.some((p) => boxIou(p.box, d.box) > 0.3)) unique.push(d);
  return unique;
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
    const foundFaces = detectFaces(bitmap, data.timestamp);
    const foundObjects = objects.detectForVideo(bitmap, data.timestamp).detections;
    const detections = [
      ...foundFaces,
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
