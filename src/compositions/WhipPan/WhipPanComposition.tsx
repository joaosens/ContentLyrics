import React, { useMemo } from 'react';
import {
  AbsoluteFill,
  Audio,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { BackgroundLoop } from '../../components/BackgroundLoop';
import type { MeowvibesiaProps } from '../../types/lyrics';
import {
  computeGlobalFadeOut,
  computeStrobePulse,
  resolveStrobeSettings,
} from '../../utils/rhythmEffects';
import { CameraDynamics } from './CameraDynamics';
import { StaticLyrics } from './StaticLyrics';
import { WORLD_HEIGHT, WORLD_WIDTH } from './constants';

export const WhipPanComposition: React.FC<MeowvibesiaProps> = ({
  audio_file,
  bg_video_file,
  is_muted,
  total_frames,
  intro_outro_focus,
  sentences,
  enable_strobe = true,
  strobe_intensity = 0.3,
  energy_peaks = [],
  fade_out_frames = 0,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const effectiveTotalFrames = Math.max(1, total_frames || durationInFrames);

  const sortedPeaks = useMemo(
    () => [...energy_peaks].sort((a, b) => a - b),
    [energy_peaks],
  );

  const { enabled: strobeEnabled, minOpacity: safeStrobeIntensity } =
    resolveStrobeSettings(enable_strobe, strobe_intensity);

  const { opacity: bgStrobeOpacity, scale: bgHeartbeatScale } =
    computeStrobePulse(
      frame,
      sortedPeaks,
      strobeEnabled,
      safeStrobeIntensity,
    );

  const globalFadeOut = computeGlobalFadeOut(
    frame,
    effectiveTotalFrames,
    fade_out_frames,
  );

  return (
    <AbsoluteFill style={{ backgroundColor: '#05040a', overflow: 'hidden' }}>
      <Audio
        src={staticFile(audio_file)}
        volume={(f) =>
          computeGlobalFadeOut(f, effectiveTotalFrames, fade_out_frames)
        }
      />
      <AbsoluteFill style={{ opacity: globalFadeOut }}>
        <CameraDynamics
          sentences={sentences}
          introOutroFocus={intro_outro_focus}
          totalFrames={effectiveTotalFrames}
        >
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: WORLD_WIDTH,
              height: WORLD_HEIGHT,
              zIndex: 1,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: '100%',
                height: '100%',
                opacity: bgStrobeOpacity,
                transform: `scale(${bgHeartbeatScale.toFixed(4)})`,
                transformOrigin: 'center center',
                willChange: 'opacity, transform',
              }}
            >
              <BackgroundLoop bgVideoFile={bg_video_file} muted={is_muted} />
            </div>
          </div>
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: WORLD_WIDTH,
              height: WORLD_HEIGHT,
              zIndex: 10,
              opacity: 1,
              pointerEvents: 'none',
            }}
          >
            <StaticLyrics sentences={sentences} />
          </div>
        </CameraDynamics>
        <AbsoluteFill
          style={{
            zIndex: 20,
            background:
              'radial-gradient(ellipse at center, rgba(0, 0, 0, 0) 58%, rgba(4, 3, 10, 0.56) 100%)',
            pointerEvents: 'none',
          }}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
