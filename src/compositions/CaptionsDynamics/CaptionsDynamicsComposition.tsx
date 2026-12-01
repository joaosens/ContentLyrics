import React from 'react';
import {
  AbsoluteFill,
  Audio,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { BackgroundLoop } from '../../components/BackgroundLoop';
import { DynamicCamera } from './DynamicCamera';
import { KineticLyrics } from './KineticLyrics';
import type { MeowvibesiaProps } from '../../types/lyrics';
import { computeGlobalFadeOut } from '../../utils/rhythmEffects';

export const CaptionsDynamicsComposition: React.FC<MeowvibesiaProps> = ({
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
    <AbsoluteFill style={{ backgroundColor: '#07060d', overflow: 'hidden' }}>
      <Audio
        src={staticFile(audio_file)}
        volume={(f) =>
          computeGlobalFadeOut(f, effectiveTotalFrames, fade_out_frames)
        }
      />
      <AbsoluteFill style={{ opacity: globalFadeOut }}>
        <AbsoluteFill style={{ zIndex: 1, overflow: 'hidden' }}>
          <BackgroundLoop bgVideoFile={bg_video_file} muted={is_muted} />
        </AbsoluteFill>
        <AbsoluteFill style={{ zIndex: 10, opacity: 1, pointerEvents: 'none' }}>
          <DynamicCamera
            sentences={sentences}
            introOutroFocus={intro_outro_focus}
            totalFrames={effectiveTotalFrames}
          >
            <KineticLyrics sentences={sentences} />
          </DynamicCamera>
        </AbsoluteFill>
        <AbsoluteFill
          style={{
            zIndex: 20,
            background:
              'radial-gradient(ellipse at center, rgba(0, 0, 0, 0) 58%, rgba(4, 3, 10, 0.58) 100%)',
            pointerEvents: 'none',
          }}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
