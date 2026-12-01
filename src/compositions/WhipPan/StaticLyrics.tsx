import React, { useMemo } from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { LyricVfx } from '../../components/vfx/LyricVfx';
import { getTypographyConfig } from '../../config/typography';
import { type LyricSentence } from '../../types/lyrics';
import { groupCollidingSentences } from '../../utils/sentenceStacking';
import { WORLD_HEIGHT, WORLD_WIDTH } from './constants';

interface StaticLyricsProps {
  sentences: LyricSentence[];
}

const FADE_IN_FRAMES = 8;
const FADE_OUT_FRAMES = 14;
const WORD_UNBLUR_FRAMES = 9;
const HALATION_ATTACK_FRAMES = 4;
const HALATION_DECAY_FRAMES = 14;

function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '');
  const fullHex =
    normalized.length === 3
      ? normalized
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : normalized;
  const parsed = Number.parseInt(fullHex, 16);
  if (Number.isNaN(parsed)) {
    return `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
  }
  const r = (parsed >> 16) & 255;
  const g = (parsed >> 8) & 255;
  const b = parsed & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

export const StaticLyrics: React.FC<StaticLyricsProps> = ({ sentences }) => {
  const frame = useCurrentFrame();
  const typography = getTypographyConfig();

  const stackedSentences = useMemo(
    () =>
      groupCollidingSentences(sentences, WORLD_WIDTH, WORLD_HEIGHT).flatMap(
        (group) => group.sentences,
      ),
    [sentences],
  );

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
      {stackedSentences.map(
        ({ sentence, originalIndex, stackedBoxX, stackedBoxY, boxW, boxH }) => {
          const enterStart = sentence.startFrame - FADE_IN_FRAMES;
          const safeEnd = Math.max(sentence.startFrame + 1, sentence.endFrame);
          const exitEnd = safeEnd + FADE_OUT_FRAMES;

          if (frame < enterStart || frame > exitEnd) {
            return null;
          }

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

          const baseFontSize =
            boxW <= 200
              ? typography.fontSizeSmall
              : boxW <= 380
                ? typography.fontSizeMedium
                : typography.fontSizeLarge;
          const boxPadding =
            boxW <= 200 ? '6px 10px' : boxW <= 380 ? '8px 14px' : '12px 20px';
          const wordGap =
            boxW <= 200 ? '3px 6px' : boxW <= 380 ? '4px 8px' : '6px 10px';

          return (
            <div
              key={`${sentence.sentence_index ?? originalIndex}-${sentence.startFrame}`}
              style={{
                position: 'absolute',
                left: stackedBoxX,
                top: stackedBoxY,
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

              // Word-by-Word Unblur (12px -> 0px over the first 9 frames of the word)
              const blurPx = interpolate(
                frame,
                [item.startFrame, item.startFrame + WORD_UNBLUR_FRAMES],
                [12, 0],
                {
                  easing: Easing.out(Easing.cubic),
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                },
              );

              // Film Halation: soft analog bloom only on active word, smoothly decaying after endFrame
              const attackEnd = Math.max(
                item.startFrame + 1,
                Math.min(wordSafeEnd, item.startFrame + HALATION_ATTACK_FRAMES),
              );
              const halationIn = interpolate(
                frame,
                [item.startFrame, attackEnd],
                [0.35, 1],
                {
                  easing: Easing.out(Easing.cubic),
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                },
              );
              const halationOut = interpolate(
                frame,
                [wordSafeEnd, wordSafeEnd + HALATION_DECAY_FRAMES],
                [1, 0],
                {
                  easing: Easing.out(Easing.cubic),
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                },
              );
              const halationStrength =
                frame < item.startFrame
                  ? 0
                  : frame <= wordSafeEnd
                    ? halationIn
                    : halationOut;

              const isHighlighted = item.highlight !== null;
              const baseColor =
                item.highlight?.type === 'color'
                  ? item.highlight.value
                  : isActive
                    ? typography.colorActive
                    : typography.colorInactive;

              let baseShadow = '0 2px 10px rgba(0, 0, 0, 0.72)';
              if (halationStrength > 0.01) {
                if (item.highlight?.type === 'color') {
                  baseShadow = `0 0 12px ${hexToRgba(item.highlight.value, 0.7 * halationStrength)}, 0 0 24px ${hexToRgba(item.highlight.value, 0.4 * halationStrength)}, 0 2px 12px rgba(0, 0, 0, 0.82)`;
                } else {
                  const innerAlpha = (0.7 * halationStrength).toFixed(3);
                  const outerAlpha = (0.4 * halationStrength).toFixed(3);
                  const warmAlpha = (0.22 * halationStrength).toFixed(3);
                  baseShadow = `0 0 12px rgba(255, 255, 255, ${innerAlpha}), 0 0 24px rgba(255, 255, 255, ${outerAlpha}), 0 0 38px rgba(255, 232, 214, ${warmAlpha}), 0 2px 12px rgba(0, 0, 0, 0.82)`;
                }
              }

              const textStyle: React.CSSProperties = {
                fontFamily: typography.fontFamily,
                fontSize: isHighlighted
                  ? baseFontSize + typography.highlightSizeBoost
                  : baseFontSize,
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
                    filter:
                      blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : undefined,
                    willChange: 'filter, opacity',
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
