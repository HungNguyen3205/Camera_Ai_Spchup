// Test-only browser fixtures: simulated MediaStream zoom, real image pixels.
window.__testZoomCalls = [];
window.__testZoom = 1;
window.__subjectX = 90;
window.__blank = false;
window.__groupScene = false;
window.__testDetections = [
  {
    kind: 'person',
    label: 'person',
    score: 0.95,
    box: { x: 0.2, y: 0.22, width: 0.23, height: 0.4 },
    anchor: { x: 0.315, y: 0.29 },
  },
  {
    kind: 'object',
    label: 'bottle',
    score: 0.9,
    box: { x: 0.66, y: 0.3, width: 0.13, height: 0.19 },
  },
];
navigator.mediaDevices.getUserMedia = async (constraints) => {
  const image = new Image();
  image.src = '/images/portrait.jpg';
  await image.decode();
  const c = document.createElement('canvas');
  c.width = 390;
  c.height = 844;
  const ctx = c.getContext('2d');
  let z = 1;
  let stopped = false;
  const draw = () => {
    if (stopped) return;
    ctx.save();
    ctx.fillStyle = '#253c32';
    ctx.fillRect(0, 0, 390, 844);
    ctx.translate(195, 422);
    ctx.scale(z, z);
    ctx.translate(-195, -422);
    if (!window.__blank) {
      if (window.__groupScene) {
        ctx.drawImage(image, 15, 220, 155, 220);
        ctx.drawImage(image, 220, 220, 155, 220);
      } else ctx.drawImage(image, window.__subjectX, 210, 185, 260);
    }
    if (window.__extraImage) {
      ctx.drawImage(window.__extraImage, 40, 180, 310, 350);
    }
    ctx.restore();
    requestAnimationFrame(draw);
  };
  draw();
  const stream = c.captureStream(20),
    track = stream.getVideoTracks()[0];
  window.__lastStream = stream;
  window.__lastTrack = track;
  window.__testZoom = 1;
  const settings = track.getSettings.bind(track),
    stop = track.stop.bind(track);
  track.stop = () => {
    stopped = true;
    stop();
  };
  track.getCapabilities = () =>
    window.__noNativeZoom ? {} : { zoom: { min: 1, max: 3, step: 0.1 } };
  track.getSettings = () => ({
    ...settings(),
    zoom: z,
    facingMode: constraints?.video?.facingMode?.ideal ?? 'environment',
  });
  track.applyConstraints = async (c) => {
    const v = c.advanced?.find((x) => typeof x.zoom === 'number')?.zoom;
    if (v === undefined) return;
    window.__testZoomCalls.push({ value: v, at: performance.now() });
    await new Promise((r) => setTimeout(r, window.__zoomDelay ?? 40));
    if (window.__rejectZoom) throw new DOMException('not supported', 'OverconstrainedError');
    z = v;
    if (window.__lastTrack === track) window.__testZoom = z;
  };
  return stream;
};
if (window.__useFakeVision) {
  window.Worker = class {
    onmessage = null;
    onerror = null;
    dead = false;
    postMessage(data) {
      if (data.type === 'init') {
        setTimeout(
          () => this.onmessage?.({ data: { type: window.__modelFailure ? 'error' : 'ready' } }),
          20,
        );
        return;
      }
      if (data.type !== 'frame') return;
      const bitmap = data.bitmap,
        w = 96,
        h = Math.round((96 * bitmap.height) / bitmap.width),
        c = new OffscreenCanvas(w, h),
        ctx = c.getContext('2d');
      ctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close();
      const rgba = ctx.getImageData(0, 0, w, h).data,
        signature = new Uint8Array(w * h);
      for (let i = 0; i < signature.length; i++)
        signature[i] = Math.round(
          0.2126 * rgba[4 * i] + 0.7152 * rgba[4 * i + 1] + 0.0722 * rgba[4 * i + 2],
        );
      setTimeout(() => {
        if (!this.dead)
          this.onmessage?.({
            data: {
              type: 'result',
              id: data.id,
              capturedAt: data.capturedAt,
              inferenceMs: 15,
              detections: window.__blank ? [] : window.__testDetections,
              sample: {
                signature,
                brightness: 0.4,
                contrast: 0.2,
                motion: 0,
                suggested: 'thirds',
                reason: 'Khung hình rõ.',
                instruction: 'Thử điểm nhấn 1/3.',
                usable: true,
              },
            },
          });
      }, 20);
    }
    terminate() {
      this.dead = true;
    }
  };
}
