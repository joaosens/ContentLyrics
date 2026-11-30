import React from 'react';
import { Composition, type CalculateMetadataFunction } from 'remotion';
import defaultLyricsData from '../data/lyrics_payload.json';
import { CaptionsDynamicsComposition } from './compositions/CaptionsDynamics/CaptionsDynamicsComposition';
import { WhipPanComposition } from './compositions/WhipPan/WhipPanComposition';
import { MeowvibesiaPropsSchema, type MeowvibesiaProps } from './types/lyrics';

const defaultLyrics = MeowvibesiaPropsSchema.parse(defaultLyricsData);
const FPS = 30;

const calculateMeowvibesiaMetadata: CalculateMetadataFunction<
  MeowvibesiaProps
> = ({ props }) => {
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
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="WhipPan"
        component={WhipPanComposition}
        width={1080}
        height={1920}
        fps={FPS}
        durationInFrames={defaultLyrics.total_frames}
        schema={MeowvibesiaPropsSchema}
        defaultProps={defaultLyrics}
        calculateMetadata={calculateMeowvibesiaMetadata}
      />
      <Composition
        id="CaptionsDynamics"
        component={CaptionsDynamicsComposition}
        width={1080}
        height={1920}
        fps={FPS}
        durationInFrames={defaultLyrics.total_frames}
        schema={MeowvibesiaPropsSchema}
        defaultProps={defaultLyrics}
        calculateMetadata={calculateMeowvibesiaMetadata}
      />
    </>
  );
};
