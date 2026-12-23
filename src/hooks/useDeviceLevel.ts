import { useEffect, useRef, useState } from 'react';
import { readLevel, type DeviceLevel } from '../lib/level';

/**
 * Phone tilt from gravity (devicemotion), smoothed and rounded so the screen
 * only re-renders when the angle really moves. Android Chrome provides it on
 * HTTPS without a prompt; elsewhere it stays unavailable and nothing is shown.
 */
export function useDeviceLevel(enabled: boolean): DeviceLevel | null {
  const [level, setLevel] = useState<DeviceLevel | null>(null);
  const smooth = useRef<{ roll: number; pitch: number } | null>(null);
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setLevel(null);
      return;
    }
    let last = '';
    const onMotion = (e: DeviceMotionEvent) => {
      const g = e.accelerationIncludingGravity;
      const angle = screen.orientation?.angle ?? 0;
      const raw = readLevel(g?.x ?? null, g?.y ?? null, g?.z ?? null, angle);
      if (!raw) return;
      const s = smooth.current;
      const next = s
        ? {
            roll: s.roll + 0.25 * (raw.roll - s.roll),
            pitch: s.pitch + 0.25 * (raw.pitch - s.pitch),
          }
        : { roll: raw.roll, pitch: raw.pitch };
      smooth.current = next;
      const value: DeviceLevel = {
        roll: Math.round(next.roll * 2) / 2,
        pitch: Math.round(next.pitch),
        flat: raw.flat,
      };
      const key = `${value.roll}|${value.pitch}|${value.flat}`;
      if (key !== last) {
        last = key;
        setLevel(value);
      }
    };
    window.addEventListener('devicemotion', onMotion);
    return () => {
      window.removeEventListener('devicemotion', onMotion);
      smooth.current = null;
    };
  }, [enabled]);
  return level;
}
