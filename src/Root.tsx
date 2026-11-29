import React from 'react';
import { Composition } from 'remotion';
import defaultLyricsData from '../data/lyrics_payload.json';
import { MeowvibesiaComposition } from './compositions/MeowvibesiaComposition';
import { MeowvibesiaPropsSchema, type MeowvibesiaProps } from './types/lyrics';

const defaultLyrics = MeowvibesiaPropsSchema.parse(defaultLyricsData);

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="Meowvibesia"
      component={MeowvibesiaComposition}
      width={1080}
      height={1920}
      fps={defaultLyrics.fps}
      durationInFrames={defaultLyrics.durationInFrames}
      schema={MeowvibesiaPropsSchema}
      defaultProps={defaultLyrics}
      calculateMetadata={({ props }) => {
        const fps = props.fps || 30;
        const lastWordEnd =
          props.words.length > 0
            ? props.words[props.words.length - 1].endFrame
            : 0;
        const durationInFrames = Math.max(
          props.durationInFrames,
          lastWordEnd + fps,
        );

        return {
          fps,
          durationInFrames,
          props: {
            ...props,
            fps,
            durationInFrames,
          },
        };
      }}
    />
  );
};
