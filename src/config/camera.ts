import { readEnvInt } from './env';

export const DEFAULT_FOCUS_DURATION_FRAMES = 150;

export interface CameraFocusConfig {
  introFocusDurationFrames: number;
  outroFocusDurationFrames: number;
}

/**
 * Read Intro/Outro focus durations in frames from `.env` with a 150-frame (5s @ 30fps) fallback.
 */
export function getCameraFocusConfig(): CameraFocusConfig {
  return {
    introFocusDurationFrames: readEnvInt(
      'INTRO_FOCUS_DURATION_FRAMES',
      DEFAULT_FOCUS_DURATION_FRAMES,
      0,
    ),
    outroFocusDurationFrames: readEnvInt(
      'OUTRO_FOCUS_DURATION_FRAMES',
      DEFAULT_FOCUS_DURATION_FRAMES,
      0,
    ),
  };
}
