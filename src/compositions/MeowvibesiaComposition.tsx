import React from 'react';
import { AbsoluteFill, Audio, staticFile } from 'remotion';
import { BackgroundLoop } from '../components/BackgroundLoop';
import { DynamicCamera } from '../components/DynamicCamera';
import { KineticLyrics } from '../components/KineticLyrics';
import type { MeowvibesiaProps } from '../types/lyrics';

export const MeowvibesiaComposition: React.FC<MeowvibesiaProps> = ({
  audio_file,
  bg_video_file,
  is_muted,
  total_frames,
  intro_outro_focus,
  sentences,
}) => {
  return (
    <AbsoluteFill style={{ backgroundColor: '#07060d' }}>
      <Audio src={staticFile(audio_file)} />
      <BackgroundLoop bgVideoFile={bg_video_file} muted={is_muted} />
      <DynamicCamera
        sentences={sentences}
        introOutroFocus={intro_outro_focus}
        totalFrames={total_frames}
      >
        <KineticLyrics sentences={sentences} />
      </DynamicCamera>
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0, 0, 0, 0) 58%, rgba(4, 3, 10, 0.58) 100%)',
          pointerEvents: 'none',
        }}
      />
    </AbsoluteFill>
  );
};
