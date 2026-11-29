import React from 'react';
import { AbsoluteFill, Audio, staticFile } from 'remotion';
import { BackgroundLoop } from '../components/BackgroundLoop';
import { DynamicCamera } from '../components/DynamicCamera';
import { KineticLyrics } from '../components/KineticLyrics';
import type { MeowvibesiaProps } from '../types/lyrics';

export const MeowvibesiaComposition: React.FC<MeowvibesiaProps> = ({
  audioFile,
  bgVideoFile,
  bgDurationInSeconds,
  words,
}) => {
  return (
    <AbsoluteFill style={{ backgroundColor: '#07060d' }}>
      <Audio src={staticFile(audioFile)} />
      <BackgroundLoop
        bgVideoFile={bgVideoFile}
        bgDurationInSeconds={bgDurationInSeconds}
      />
      <DynamicCamera words={words}>
        <KineticLyrics words={words} />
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
