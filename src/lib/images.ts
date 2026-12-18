import { cropRect, outputSize, createId, ratios, type Ratio } from './geometry';
export type SourceImage = { image: HTMLImageElement; url: string; name: string };
export type Frame = {
  frameId: string;
  dataUrl: string;
  imageBase64: string;
  width: number;
  height: number;
};
export type Photo = {
  id: string;
  blob: Blob;
  url: string;
  width: number;
  height: number;
  filename: string;
};
export async function loadImageFile(file: File): Promise<SourceImage> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('Hãy chọn ảnh JPG, PNG hoặc WebP.');
  if (file.size > 20 * 1024 * 1024) throw new Error('Hãy chọn ảnh nhỏ hơn 20 MB.');
  const url = URL.createObjectURL(file),
    image = new Image();
  image.src = url;
  try {
    await image.decode();
    if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 60000000)
      throw new Error('Ảnh quá lớn.');
    return { image, url, name: file.name };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('Không mở được ảnh. Hãy chọn ảnh nhỏ hơn hoặc định dạng khác.');
  }
}
type Drawable = HTMLVideoElement | HTMLImageElement | ImageBitmap;
export function renderFrame(source: Drawable, ratio: Ratio, mirror: boolean, max: number) {
  const w =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
        ? source.naturalWidth
        : source.width;
  const h =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
        ? source.naturalHeight
        : source.height;
  const c = cropRect(w, h, ratios[ratio]),
    size = outputSize(c.sw, c.sh, max),
    canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Trình duyệt chưa thể xử lý ảnh.');
  if (mirror) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, c.sx, c.sy, c.sw, c.sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}
export function analysisFrame(source: Drawable, ratio: Ratio, mirror: boolean): Frame {
  const canvas = renderFrame(source, ratio, mirror, 1024);
  let dataUrl = canvas.toDataURL('image/jpeg', 0.76);
  if (dataUrl.length > 1360000) dataUrl = canvas.toDataURL('image/jpeg', 0.5);
  if (dataUrl.length > 1360000) throw new Error('Chưa nén được ảnh. Hãy thử khung khác.');
  return {
    frameId: createId(),
    dataUrl,
    imageBase64: dataUrl.split(',')[1],
    width: canvas.width,
    height: canvas.height,
  };
}
export async function takePhoto(
  source: HTMLVideoElement | HTMLImageElement,
  ratio: Ratio,
  mirror: boolean,
  track?: MediaStreamTrack,
): Promise<Photo> {
  let canvas: HTMLCanvasElement | undefined;
  const Capture = (
    window as unknown as {
      ImageCapture?: new (t: MediaStreamTrack) => { takePhoto: () => Promise<Blob> };
    }
  ).ImageCapture;
  if (track && Capture) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const blob = await Promise.race([
        new Capture(track).takePhoto(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('timeout')), 6000);
        }),
      ]);
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      try {
        canvas = renderFrame(bitmap, ratio, mirror, 4096);
      } finally {
        bitmap.close();
      }
    } catch {
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  canvas ??= renderFrame(source, ratio, mirror, 4096);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas!.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Chưa lưu được ảnh.'))),
      'image/jpeg',
      0.94,
    ),
  );
  return {
    id: createId(),
    blob,
    url: URL.createObjectURL(blob),
    width: canvas.width,
    height: canvas.height,
    filename: `goc-dep-${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`,
  };
}
export function downloadPhoto(p: Photo) {
  const a = document.createElement('a');
  a.href = p.url;
  a.download = p.filename;
  document.body.append(a);
  a.click();
  a.remove();
}
export async function sharePhoto(p: Photo) {
  const file = new File([p.blob], p.filename, { type: 'image/jpeg' });
  if (!navigator.canShare?.({ files: [file] })) return false;
  await navigator.share({ files: [file], title: 'Một góc đẹp của tôi' });
  return true;
}
