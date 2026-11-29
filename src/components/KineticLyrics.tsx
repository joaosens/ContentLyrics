import React from 'react';
import { loadFont } from '@remotion/google-fonts/PlayfairDisplay';
import {
  AbsoluteFill,
  Easing,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { LyricWord } from '../types/lyrics';
import { LyricVfx } from './vfx/LyricVfx';

const { fontFamily } = loadFont('normal', {
  weights: ['400', '600', '700'],
  subsets: ['latin'],
});

interface KineticLyricsProps {
  words: LyricWord[];
}

const FADE_IN_FRAMES = 6;
const FADE_OUT_FRAMES = 16;

export const KineticLyrics: React.FC<KineticLyricsProps> = ({ words }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();

  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {words.map((item) => {
        const enterStart = Math.max(0, item.startFrame - FADE_IN_FRAMES);
        const exitEnd = item.endFrame + FADE_OUT_FRAMES;

        if (frame < enterStart || frame > exitEnd) {
          return null;
        }

        const safeEnd = Math.max(item.startFrame + 1, item.endFrame);
        const opacity = interpolate(
          frame,
          [enterStart, item.startFrame, safeEnd, exitEnd],
          [0, 1, 1, 0],
          {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
            easing: Easing.inOut(Easing.ease),
          },
        );

        const blurPx = interpolate(
          frame,
          [enterStart, item.startFrame, safeEnd, exitEnd],
          [14, 0, 0, 12],
          {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          },
        );

        const translateY = interpolate(
          frame,
          [enterStart, item.startFrame, safeEnd, exitEnd],
          [18, 0, -4, -14],
          {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          },
        );

        const wordScale = interpolate(
          frame,
          [enterStart, item.startFrame],
          [0.94, 1],
          {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
            easing: Easing.out(Easing.cubic),
          },
        );

        const isHighlighted = item.highlight !== null;
        const baseColor =
          item.highlight?.type === 'color' ? item.highlight.value : '#F7F3EE';

        const baseShadow =
          item.highlight?.type === 'color'
            ? `0 0 24px ${item.highlight.value}aa, 0 4px 28px rgba(0, 0, 0, 0.8)`
            : '0 0 20px rgba(255, 244, 236, 0.42), 0 4px 26px rgba(0, 0, 0, 0.78)';

        const textStyle: React.CSSProperties = {
          fontFamily: `${fontFamily}, "Playfair Display", Georgia, serif`,
          fontSize: isHighlighted ? 84 : 76,
          fontWeight: isHighlighted ? 600 : 400,
          fontStyle: isHighlighted ? 'italic' : 'normal',
          letterSpacing: '0.03em',
          lineHeight: 1.1,
          color: baseColor,
          textShadow: baseShadow,
          filter: blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : undefined,
          whiteSpace: 'nowrap',
          userSelect: 'none',
        };

        const localFrame = Math.max(0, frame - item.startFrame);

        return (
          <div
            key={`${item.index}-${item.startFrame}`}
            style={{
              position: 'absolute',
              left: item.x * width,
              top: item.y * height,
              opacity,
              transform: `translate(-50%, -50%) translateY(${translateY.toFixed(2)}px) scale(${wordScale.toFixed(4)})`,
              willChange: 'transform, opacity, filter',
            }}
          >
            {item.highlight?.type === 'vfx' ? (
              <LyricVfx
                text={item.word}
                effect={item.highlight.value}
                wordIndex={item.index}
                localFrame={localFrame}
                baseStyle={textStyle}
              />
            ) : (
              <span style={textStyle}>{item.word}</span>
            )}
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
