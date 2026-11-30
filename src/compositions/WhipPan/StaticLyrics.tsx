import React from 'react';
import { loadFont } from '@remotion/google-fonts/PlayfairDisplay';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { LyricVfx } from '../../components/vfx/LyricVfx';
import {
  getSentenceBoxSize,
  type LyricSentence,
} from '../../types/lyrics';
import { WORLD_HEIGHT, WORLD_WIDTH } from './constants';

const { fontFamily } = loadFont('normal', {
  weights: ['400', '600', '700'],
  subsets: ['latin'],
});

interface StaticLyricsProps {
  sentences: LyricSentence[];
}

const FADE_IN_FRAMES = 8;
const FADE_OUT_FRAMES = 14;

export const StaticLyrics: React.FC<StaticLyricsProps> = ({ sentences }) => {
  const frame = useCurrentFrame();

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: WORLD_WIDTH,
        height: WORLD_HEIGHT,
        pointerEvents: 'none',
      }}
    >
      {sentences.map((sentence, sIdx) => {
        const enterStart = sentence.startFrame - FADE_IN_FRAMES;
        const safeEnd = Math.max(sentence.startFrame + 1, sentence.endFrame);
        const exitEnd = safeEnd + FADE_OUT_FRAMES;

        if (frame < enterStart || frame > exitEnd) {
          return null;
        }

        const { width: boxW, height: boxH } = getSentenceBoxSize(sentence);

        const boxOpacity = interpolate(
          frame,
          [enterStart, sentence.startFrame, safeEnd, exitEnd],
          [0, 1, 1, 0],
          {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
            easing: Easing.inOut(Easing.ease),
          },
        );

        const baseFontSize = boxW <= 200 ? 15 : boxW <= 380 ? 22 : 34;
        const boxPadding =
          boxW <= 200 ? '6px 10px' : boxW <= 380 ? '8px 14px' : '12px 20px';
        const wordGap =
          boxW <= 200 ? '3px 6px' : boxW <= 380 ? '4px 8px' : '6px 10px';

        return (
          <div
            key={`${sentence.sentence_index ?? sIdx}-${sentence.startFrame}`}
            style={{
              position: 'absolute',
              left: sentence.box_x,
              top: sentence.box_y,
              width: boxW,
              height: boxH,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              alignContent: 'center',
              justifyContent: 'center',
              gap: wordGap,
              padding: boxPadding,
              boxSizing: 'border-box',
              textAlign: 'center',
              opacity: boxOpacity,
            }}
          >
            {sentence.words.map((item, wIdx) => {
              const wordEnterStart = item.startFrame - 5;
              const wordSafeEnd = Math.max(item.startFrame + 1, item.endFrame);
              const isActive =
                frame >= item.startFrame && frame <= wordSafeEnd;

              const wordOpacity = interpolate(
                frame,
                [wordEnterStart, item.startFrame],
                [0.42, 1],
                {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                },
              );

              const isHighlighted = item.highlight !== null;
              const baseColor =
                item.highlight?.type === 'color'
                  ? item.highlight.value
                  : isActive
                    ? '#FFFFFF'
                    : '#EDE7E1';

              const baseShadow =
                item.highlight?.type === 'color'
                  ? `0 0 18px ${item.highlight.value}aa, 0 3px 18px rgba(0, 0, 0, 0.85)`
                  : isActive
                    ? '0 0 18px rgba(255, 244, 236, 0.6), 0 3px 18px rgba(0, 0, 0, 0.85)'
                    : '0 0 10px rgba(255, 244, 236, 0.25), 0 3px 16px rgba(0, 0, 0, 0.8)';

              const textStyle: React.CSSProperties = {
                fontFamily: `${fontFamily}, "Playfair Display", Georgia, serif`,
                fontSize: isHighlighted ? baseFontSize + 4 : baseFontSize,
                fontWeight: isHighlighted || isActive ? 600 : 400,
                fontStyle: isHighlighted ? 'italic' : 'normal',
                letterSpacing: '0.02em',
                lineHeight: 1.2,
                color: baseColor,
                textShadow: baseShadow,
                userSelect: 'none',
              };

              const wordKey = item.index ?? wIdx;
              const localFrame = Math.max(0, frame - item.startFrame);

              return (
                <span
                  key={`${wordKey}-${item.startFrame}`}
                  style={{
                    display: 'inline-block',
                    opacity: wordOpacity,
                  }}
                >
                  {item.highlight?.type === 'vfx' ? (
                    <LyricVfx
                      text={item.word}
                      effect={item.highlight.value}
                      wordIndex={wordKey}
                      localFrame={localFrame}
                      baseStyle={textStyle}
                    />
                  ) : (
                    <span style={textStyle}>{item.word}</span>
                  )}
                </span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};
