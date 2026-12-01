import React from 'react';
import {
  AbsoluteFill,
  Audio,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { BackgroundLoop } from '../../components/BackgroundLoop';
import type { MeowvibesiaProps } from '../../types/lyrics';
import { computeGlobalFadeOut } from '../../utils/rhythmEffects';
import { CameraDynamics } from './CameraDynamics';
import { StaticLyrics } from './StaticLyrics';

export const WhipPanComposition: React.FC<MeowvibesiaProps> = ({
  audio_file,
  bg_video_file,
  is_muted,
  total_frames,
  intro_outro_focus,
  sentences,
  fade_out_frames = 0,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const effectiveTotalFrames = Math.max(1, total_frames || durationInFrames);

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
          background={
            <BackgroundLoop bgVideoFile={bg_video_file} muted={is_muted} />
          }
        >
          <StaticLyrics sentences={sentences} />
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
