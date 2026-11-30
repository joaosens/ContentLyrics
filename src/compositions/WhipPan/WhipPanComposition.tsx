import React from 'react';
import { AbsoluteFill, Audio, staticFile } from 'remotion';
import { BackgroundLoop } from '../../components/BackgroundLoop';
import type { MeowvibesiaProps } from '../../types/lyrics';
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
}) => {
  return (
    <AbsoluteFill style={{ backgroundColor: '#05040a', overflow: 'hidden' }}>
      <Audio src={staticFile(audio_file)} />
      <CameraDynamics
        sentences={sentences}
        introOutroFocus={intro_outro_focus}
        totalFrames={total_frames}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: WORLD_WIDTH,
            height: WORLD_HEIGHT,
          }}
        >
          <BackgroundLoop bgVideoFile={bg_video_file} muted={is_muted} />
        </div>
        <StaticLyrics sentences={sentences} />
      </CameraDynamics>
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0, 0, 0, 0) 58%, rgba(4, 3, 10, 0.56) 100%)',
          pointerEvents: 'none',
        }}
      />
    </AbsoluteFill>
  );
};
