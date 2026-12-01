import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { getTypographyConfig } from '../../config/typography';
import {
  getSentenceBoxSize,
  type LyricSentence,
} from '../../types/lyrics';
import { LyricVfx } from '../../components/vfx/LyricVfx';

interface KineticLyricsProps {
  sentences: LyricSentence[];
}

const BOX_FADE_IN = 8;
const BOX_FADE_OUT = 18;
const WORD_FADE_IN = 6;

export const KineticLyrics: React.FC<KineticLyricsProps> = ({ sentences }) => {
  const frame = useCurrentFrame();
  const typography = getTypographyConfig();

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', overflow: 'visible' }}>
      {sentences.map((sentence, sIdx) => {
        const boxEnterStart = sentence.startFrame - BOX_FADE_IN;
        const boxSafeEnd = Math.max(sentence.startFrame + 1, sentence.endFrame);
        const boxExitEnd = boxSafeEnd + BOX_FADE_OUT;

        if (frame < boxEnterStart || frame > boxExitEnd) {
          return null;
        }

        const boxOpacity = interpolate(
          frame,
          [boxEnterStart, sentence.startFrame, boxSafeEnd, boxExitEnd],
          [0, 1, 1, 0],
          {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
            easing: Easing.inOut(Easing.ease),
          },
        );

        const boxTranslateY = interpolate(
          frame,
          [boxEnterStart, sentence.startFrame, boxSafeEnd, boxExitEnd],
          [16, 0, -2, -14],
          {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          },
        );

        const { width: boxW, height: boxH } = getSentenceBoxSize(sentence);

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
              gap: '10px 18px',
              padding: '16px 24px',
              boxSizing: 'border-box',
              textAlign: 'center',
              opacity: boxOpacity,
              transform: `translateY(${boxTranslateY.toFixed(2)}px)`,
              willChange: 'transform, opacity',
            }}
          >
            {sentence.words.map((item, wIdx) => {
              const wordEnterStart = item.startFrame - WORD_FADE_IN;
              const wordSafeEnd = Math.max(item.startFrame + 1, item.endFrame);
              const isActive =
                frame >= item.startFrame && frame <= wordSafeEnd;

              const wordOpacity = interpolate(
                frame,
                [wordEnterStart, item.startFrame],
                [0.25, 1],
                {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                  easing: Easing.out(Easing.ease),
                },
              );

              const blurPx = interpolate(
                frame,
                [wordEnterStart, item.startFrame],
                [10, 0],
                {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                },
              );

              const wordScale = isActive
                ? interpolate(
                    frame,
                    [item.startFrame, wordSafeEnd],
                    [1.04, 1.0],
                    {
                      extrapolateLeft: 'clamp',
                      extrapolateRight: 'clamp',
                    },
                  )
                : 1;

              const isHighlighted = item.highlight !== null;
              const baseColor =
                item.highlight?.type === 'color'
                  ? item.highlight.value
                  : isActive
                    ? typography.colorActive
                    : typography.colorInactive;

              const baseShadow =
                item.highlight?.type === 'color'
                  ? `0 0 24px ${item.highlight.value}aa, 0 4px 28px rgba(0, 0, 0, 0.85)`
                  : isActive
                    ? '0 0 22px rgba(255, 244, 236, 0.56), 0 4px 26px rgba(0, 0, 0, 0.82)'
                    : '0 0 14px rgba(255, 244, 236, 0.28), 0 4px 22px rgba(0, 0, 0, 0.78)';

              const textStyle: React.CSSProperties = {
                fontFamily: typography.fontFamily,
                fontSize: isHighlighted ? 56 + typography.highlightSizeBoost : 56,
                fontWeight:
                  isHighlighted || isActive
                    ? typography.fontWeightActive
                    : typography.fontWeightNormal,
                fontStyle:
                  isHighlighted && typography.highlightItalic
                    ? 'italic'
                    : 'normal',
                letterSpacing: typography.letterSpacing,
                lineHeight: typography.lineHeight,
                color: baseColor,
                textShadow: baseShadow,
                filter:
                  blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : undefined,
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
                    transform: `scale(${wordScale.toFixed(4)})`,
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
    </AbsoluteFill>
  );
};
