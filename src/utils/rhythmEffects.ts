import { Easing, interpolate } from 'remotion';
import type { LyricSentence } from '../types/lyrics';

/** Safe minimum background opacity so the background never goes 100% black. */
export const MIN_SAFE_STROBE_OPACITY = 0.3;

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
 * Find the currently active sentence at `frame`, or `null` if none is active.
 */
export function findActiveSentence(
  frame: number,
  sentences: readonly LyricSentence[],
): LyricSentence | null {
  return (
    sentences.find(
      (sentence) => frame >= sentence.startFrame && frame <= sentence.endFrame,
    ) ?? null
  );
}

/**
 * Compute hard-cut alternating Flash / Blackout per pronounced word on strong sentences.
 */
export function computeWordStrobeEffect(
  frame: number,
  currentSentence: LyricSentence | null,
  strobeIntensity: number,
  enabled = true,
): { opacity: number; filter: string } {
  if (!enabled || !currentSentence || !currentSentence.is_strobe_active) {
    return { opacity: 1, filter: 'brightness(1)' };
  }

  const safeIntensity = Math.max(
    MIN_SAFE_STROBE_OPACITY,
    Math.min(
      1,
      Number.isFinite(strobeIntensity)
        ? strobeIntensity
        : MIN_SAFE_STROBE_OPACITY,
    ),
  );

  const activeWordIndex = currentSentence.words.findIndex(
    (w) => frame >= w.startFrame && frame <= w.endFrame,
  );

  if (activeWordIndex >= 0 && activeWordIndex % 2 === 1) {
    return { opacity: safeIntensity, filter: 'brightness(0.5)' };
  }

  return { opacity: 1, filter: 'brightness(1.5)' };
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
