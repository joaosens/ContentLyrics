import { Easing, interpolate } from 'remotion';

/** Safe minimum background opacity so the background never goes 100% black. */
export const MIN_SAFE_STROBE_OPACITY = 0.3;

/** Decay window (in frames) for the organic Fast Attack / Slow Release strobe pulse. */
export const STROBE_DECAY_FRAMES = 20;

/** Subtle scale boost on peak frames for the background Heartbeat effect. */
export const HEARTBEAT_MAX_SCALE = 1.05;

function readEnvValue(key: string): string | undefined {
  if (typeof process === 'undefined' || !process.env) {
    return undefined;
  }
  return process.env[key];
}

/**
 * Resolve strobe settings from Remotion-injected env vars (REMOTION_*) or payload props,
 * always enforcing the safe minimum opacity floor (>= 0.3).
 */
export function resolveStrobeSettings(
  propEnabled?: boolean,
  propIntensity?: number,
): { enabled: boolean; minOpacity: number } {
  const rawEnabled =
    readEnvValue('REMOTION_ENABLE_STROBE') ?? readEnvValue('ENABLE_STROBE');
  const enabled =
    rawEnabled !== undefined
      ? !['false', '0', 'no', 'n'].includes(rawEnabled.trim().toLowerCase())
      : (propEnabled ?? true);

  const rawIntensity =
    readEnvValue('REMOTION_STROBE_INTENSITY') ??
    readEnvValue('STROBE_INTENSITY');
  const parsedIntensity =
    rawIntensity !== undefined ? Number.parseFloat(rawIntensity) : propIntensity;
  const fallbackIntensity =
    parsedIntensity !== undefined && Number.isFinite(parsedIntensity)
      ? parsedIntensity
      : MIN_SAFE_STROBE_OPACITY;

  const minOpacity = Math.max(
    MIN_SAFE_STROBE_OPACITY,
    Math.min(1, fallbackIntensity),
  );

  return { enabled, minOpacity };
}

/**
 * Binary search for the latest energy peak at or before `frame`.
 */
export function findLastPassedPeak(
  frame: number,
  sortedPeaks: readonly number[],
): number | null {
  if (sortedPeaks.length === 0 || frame < sortedPeaks[0]) {
    return null;
  }

  let low = 0;
  let high = sortedPeaks.length - 1;
  let result = -1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (sortedPeaks[mid] <= frame) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result >= 0 ? sortedPeaks[result] : null;
}

/**
 * Compute organic Fast Attack / Slow Release opacity and Heartbeat scale for the background only.
 */
export function computeStrobePulse(
  frame: number,
  sortedPeaks: readonly number[],
  enabled: boolean,
  rawIntensity: number,
): { opacity: number; scale: number } {
  if (!enabled || sortedPeaks.length === 0) {
    return { opacity: 1, scale: 1 };
  }

  const safeMinOpacity = Math.max(
    MIN_SAFE_STROBE_OPACITY,
    Math.min(1, Number.isFinite(rawIntensity) ? rawIntensity : MIN_SAFE_STROBE_OPACITY),
  );

  const lastPeak = findLastPassedPeak(frame, sortedPeaks);
  if (lastPeak === null) {
    return { opacity: 1, scale: 1 };
  }

  const framesSincePeak = frame - lastPeak;
  if (framesSincePeak > STROBE_DECAY_FRAMES) {
    return { opacity: 1, scale: 1 };
  }

  const opacity = interpolate(
    framesSincePeak,
    [0, STROBE_DECAY_FRAMES],
    [safeMinOpacity, 1],
    {
      easing: Easing.out(Easing.exp),
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
  );

  const scale = interpolate(
    framesSincePeak,
    [0, STROBE_DECAY_FRAMES],
    [HEARTBEAT_MAX_SCALE, 1],
    {
      easing: Easing.out(Easing.exp),
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
  );

  return { opacity, scale };
}

/**
 * Compute global fade-out multiplier (1 -> 0) over the final `fadeOutFrames` frames.
 */
export function computeGlobalFadeOut(
  frame: number,
  totalFrames: number,
  fadeOutFrames: number,
): number {
  if (!fadeOutFrames || fadeOutFrames <= 0) {
    return 1;
  }

  const safeTotal = Math.max(1, totalFrames);
  const safeFade = Math.min(fadeOutFrames, safeTotal);
  const fadeStart = Math.max(0, safeTotal - safeFade);
  const fadeEnd = Math.max(fadeStart + 1, safeTotal - 1);

  return interpolate(frame, [fadeStart, fadeEnd], [1, 0], {
    easing: Easing.inOut(Easing.ease),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
}
