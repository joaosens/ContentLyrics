import React from 'react';
import { Composition } from 'remotion';
import defaultLyricsData from '../data/lyrics_payload.json';
import { MeowvibesiaComposition } from './compositions/MeowvibesiaComposition';
import { MeowvibesiaPropsSchema } from './types/lyrics';

const defaultLyrics = MeowvibesiaPropsSchema.parse(defaultLyricsData);
const FPS = 30;

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="Meowvibesia"
      component={MeowvibesiaComposition}
      width={1080}
      height={1920}
      fps={FPS}
      durationInFrames={defaultLyrics.total_frames}
      schema={MeowvibesiaPropsSchema}
      defaultProps={defaultLyrics}
      calculateMetadata={({ props }) => {
        const lastSentenceEnd =
          props.sentences.length > 0
            ? props.sentences[props.sentences.length - 1].endFrame
            : 0;
        const durationInFrames = Math.max(
          props.total_frames,
          lastSentenceEnd + FPS,
        );

        return {
          fps: FPS,
          durationInFrames,
          props: {
            ...props,
            total_frames: durationInFrames,
          },
        };
      }}
    />
  );
};
