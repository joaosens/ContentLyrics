import { Easing, interpolate } from 'remotion';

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
