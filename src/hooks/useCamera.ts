import { useCallback, useEffect, useRef, useState } from 'react';
import { readZoom, noZoom, clampZoom, type ZoomState } from '../lib/zoom';
export function useCamera(facing: 'environment' | 'user', enabled: boolean, onSuspend: () => void) {
  const videoRef = useRef<HTMLVideoElement>(null),
    streamRef = useRef<MediaStream | null>(null),
    generation = useRef(0),
    callback = useRef(onSuspend);
  callback.current = onSuspend;
  const [zoom, setZoomState] = useState<ZoomState>({ ...noZoom });
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const zoomTarget = useRef<number | null>(null),
    zoomRunning = useRef<number | null>(null);
  const [session, setSession] = useState(0);
  const [status, setStatus] = useState<'requesting' | 'ready' | 'paused' | 'error'>('requesting'),
    [error, setError] = useState(''),
    [mirror, setMirror] = useState(false);
  const stop = useCallback(() => {
    generation.current++;
    zoomTarget.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);
  const open = useCallback(async () => {
    stop();
    const version = generation.current;
    setStatus('requesting');
    setError('');
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setStatus('error');
      setError('Camera cần đường link HTTPS. Anh/chị có thể chọn ảnh từ máy để trải nghiệm trước.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facing },
          width: { ideal: 1920 },
          height: { ideal: 1440 },
          frameRate: { ideal: 24, max: 30 },
          ...((
            navigator.mediaDevices.getSupportedConstraints() as MediaTrackSupportedConstraints & {
              zoom?: boolean;
            }
          ).zoom
            ? { zoom: true }
            : {}),
        },
        audio: false,
      });
      if (version !== generation.current || document.hidden) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const v = videoRef.current;
      if (!v) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setZoomState(readZoom(stream.getVideoTracks()[0]));
      const actual = stream.getVideoTracks()[0]?.getSettings().facingMode;
      setMirror(actual === 'user' || (!actual && facing === 'user'));
      v.srcObject = stream;
      await v.play();
      if (version !== generation.current) return;
      if (!v.videoWidth) throw new Error('Not ready');
      setStatus('ready');
      setSession((s) => s + 1);
    } catch (e) {
      if (version !== generation.current) return;
      stop();
      setStatus('error');
      const n = (e as { name?: string }).name;
      setError(
        n === 'NotAllowedError'
          ? 'Chưa được cấp quyền camera. Hãy cho phép Camera trong cài đặt trang rồi mở lại.'
          : n === 'NotFoundError'
            ? 'Chưa tìm thấy camera. Hãy chọn ảnh có sẵn.'
            : n === 'NotReadableError'
              ? 'Camera có thể đang được ứng dụng khác dùng. Hãy đóng ứng dụng đó và thử lại.'
              : 'Chưa mở được camera. Hãy thử lại hoặc chọn ảnh từ máy.',
      );
    }
  }, [facing, stop]);
  const setZoom = useCallback(async (value: number) => {
    if (!zoomRef.current.supported || !Number.isFinite(value) || document.hidden) return;
    zoomTarget.current = clampZoom(value, zoomRef.current);
    const version = generation.current;
    if (zoomRunning.current === version) return;
    zoomRunning.current = version;
    try {
      while (zoomTarget.current !== null && version === generation.current) {
        const target = zoomTarget.current;
        zoomTarget.current = null;
        const track = streamRef.current?.getVideoTracks()[0];
        if (!track || track.readyState !== 'live') break;
        setZoomState((z) => ({ ...z, busy: true, error: '' }));
        try {
          await track.applyConstraints({ advanced: [{ zoom: target } as MediaTrackConstraintSet] });
          if (version !== generation.current || document.hidden) return;
          const measured = readZoom(track);
          // Only report a measured zoom; accepting a constraint alone does not
          // prove that the browser applied it to the camera stream.
          setZoomState(measured);
        } catch {
          if (version === generation.current)
            setZoomState((z) => ({
              ...z,
              busy: false,
              error:
                'Camera chưa áp dụng được mức zoom này. Thử mức khác hoặc thay đổi khoảng cách.',
            }));
          if (version === generation.current) zoomTarget.current = null;
        }
      }
    } finally {
      if (zoomRunning.current === version) zoomRunning.current = null;
    }
  }, []);
  useEffect(() => {
    if (enabled) void open();
    return stop;
  }, [enabled, open, stop]);
  useEffect(() => {
    const handle = () => {
      if (document.hidden && enabled) {
        stop();
        setStatus('paused');
        callback.current();
      }
    };
    document.addEventListener('visibilitychange', handle);
    return () => document.removeEventListener('visibilitychange', handle);
  }, [enabled, stop]);
  return { videoRef, streamRef, status, error, mirror, open, zoom, setZoom, session };
}
