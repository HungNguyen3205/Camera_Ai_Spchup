export type DeviceLevel = {
  /** Degrees the phone is turned clockwise from level, in screen space. */
  roll: number;
  /** Degrees the rear camera aims below the horizon (negative = above). */
  pitch: number;
  /** The phone lies nearly flat, so roll means nothing. */
  flat: boolean;
};

/**
 * accelerationIncludingGravity points "up" in device axes (x right, y toward
 * the top of the screen, z out of the screen). Turning the phone clockwise by θ
 * gives x = -g·sinθ, y = g·cosθ. Lying face up gives z = +g, when the rear
 * camera aims at the floor.
 */
export function readLevel(
  x: number | null,
  y: number | null,
  z: number | null,
  screenAngle = 0,
): DeviceLevel | null {
  if (x === null || y === null || z === null) return null;
  const g = Math.hypot(x, y, z);
  if (g < 4 || g > 16) return null; // shaking or a broken sensor
  const inPlane = Math.hypot(x, y);
  const pitch = (Math.atan2(z, inPlane) * 180) / Math.PI;
  let roll = (Math.atan2(-x, y) * 180) / Math.PI - screenAngle;
  roll = ((((roll + 180) % 360) + 360) % 360) - 180;
  return { roll, pitch, flat: Math.abs(pitch) > 60 };
}

/** Tilt worth correcting for the scene: horizons and buildings show it most. */
export function needsLevel(level: DeviceLevel | null, strict: boolean): boolean {
  if (!level || level.flat || Math.abs(level.roll) > 30) return false;
  return Math.abs(level.roll) > (strict ? 2.5 : 5);
}
