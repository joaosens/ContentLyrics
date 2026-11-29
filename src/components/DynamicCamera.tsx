import React from 'react';
import {
  AbsoluteFill,
  Easing,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { LyricWord } from '../types/lyrics';

interface DynamicCameraProps {
  words: LyricWord[];
  children: React.ReactNode;
}

const PAN_TRANSITION_FRAMES = 12;

function resolveActiveWordIndex(words: LyricWord[], frame: number): number {
  if (words.length === 0) {
    return -1;
  }

  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (frame >= w.startFrame && frame <= w.endFrame) {
      return i;
    }
  }

  let latestStarted = 0;
  for (let i = 0; i < words.length; i += 1) {
    if (words[i].startFrame <= frame) {
      latestStarted = i;
    } else {
      break;
    }
  }
  return latestStarted;
}

export const DynamicCamera: React.FC<DynamicCameraProps> = ({
  words,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  const activeIdx = resolveActiveWordIndex(words, frame);
  if (activeIdx < 0) {
    return <AbsoluteFill>{children}</AbsoluteFill>;
  }

  const activeWord = words[activeIdx];
  const prevWord = activeIdx > 0 ? words[activeIdx - 1] : activeWord;

  const localFrame = Math.max(0, frame - activeWord.startFrame);

  const focusX = interpolate(
    frame,
    [activeWord.startFrame, activeWord.startFrame + PAN_TRANSITION_FRAMES],
    [prevWord.x, activeWord.x],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.out(Easing.cubic),
    },
  );

  const focusY = interpolate(
    frame,
    [activeWord.startFrame, activeWord.startFrame + PAN_TRANSITION_FRAMES],
    [prevWord.y, activeWord.y],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.out(Easing.cubic),
    },
  );

  const zoomSpring = spring({
    frame: localFrame,
    fps,
    config: {
      damping: 18,
      stiffness: 90,
      mass: 0.9,
    },
  });

  const targetScale = activeWord.highlight !== null ? 1.18 : 1.14;
  const scale = interpolate(zoomSpring, [0, 1], [1.06, targetScale]);

  // Parallax camera pan towards the active word's spatial coordinates
  const panFromWordX = (0.5 - focusX) * width * 0.28;
  const panFromWordY = (0.5 - focusY) * height * 0.22;

  // Gentle deterministic dreamcore drift
  const driftX = Math.sin(frame / 45) * 10;
  const driftY = Math.cos(frame / 55) * 8;

  const translateX = panFromWordX + driftX;
  const translateY = panFromWordY + driftY;

  return (
    <AbsoluteFill
      style={{
        transform: `translate3d(${translateX.toFixed(2)}px, ${translateY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`,
        transformOrigin: 'center center',
        willChange: 'transform',
      }}
    >
      {children}
    </AbsoluteFill>
  );
};
