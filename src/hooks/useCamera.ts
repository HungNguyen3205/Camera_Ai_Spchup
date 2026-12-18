import { useCallback, useEffect, useRef, useState } from 'react';
export function useCamera(facing: 'environment' | 'user', enabled: boolean, onSuspend: () => void) {
  const videoRef = useRef<HTMLVideoElement>(null),
    streamRef = useRef<MediaStream | null>(null),
    generation = useRef(0),
    callback = useRef(onSuspend);
  callback.current = onSuspend;
  const [status, setStatus] = useState<'requesting' | 'ready' | 'paused' | 'error'>('requesting'),
    [error, setError] = useState(''),
    [mirror, setMirror] = useState(false);
  const stop = useCallback(() => {
    generation.current++;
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
          width: { ideal: 1280 },
          height: { ideal: 960 },
          frameRate: { ideal: 24, max: 30 },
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
      const actual = stream.getVideoTracks()[0]?.getSettings().facingMode;
      setMirror(actual === 'user' || (!actual && facing === 'user'));
      v.srcObject = stream;
      await v.play();
      if (version !== generation.current) return;
      if (!v.videoWidth) throw new Error('Not ready');
      setStatus('ready');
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
  return { videoRef, streamRef, status, error, mirror, open };
}
