import React from 'react';
import {
  AbsoluteFill,
  Easing,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { getCameraFocusConfig } from '../../config/camera';
import {
  getSentenceBoxSize,
  type LyricSentence,
} from '../../types/lyrics';

interface DynamicCameraProps {
  sentences: LyricSentence[];
  introOutroFocus: number[];
  totalFrames: number;
  children: React.ReactNode;
}

const PAN_TRANSITION_FRAMES = 14;

function resolveActiveSentenceIndex(
  sentences: LyricSentence[],
  frame: number,
): number {
  if (sentences.length === 0) {
    return -1;
  }

  for (let i = 0; i < sentences.length; i += 1) {
    const s = sentences[i];
    if (frame >= s.startFrame && frame <= s.endFrame) {
      return i;
    }
  }

  let latestStarted = 0;
  for (let i = 0; i < sentences.length; i += 1) {
    if (sentences[i].startFrame <= frame) {
      latestStarted = i;
    } else {
      break;
    }
  }
  return latestStarted;
}

function getSentenceCenter(sentence: LyricSentence): { x: number; y: number } {
  const { width, height } = getSentenceBoxSize(sentence);
  return {
    x: sentence.box_x + width / 2,
    y: sentence.box_y + height / 2,
  };
}

export const DynamicCamera: React.FC<DynamicCameraProps> = ({
  sentences,
  introOutroFocus,
  totalFrames,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  const [fx = 660, fy = 240, fw = 600, fh = 600] = introOutroFocus;
  const heroCenter = { x: fx + fw / 2, y: fy + fh / 2 };

  if (sentences.length === 0) {
    return <AbsoluteFill>{children}</AbsoluteFill>;
  }

  const { introFocusDurationFrames, outroFocusDurationFrames } =
    getCameraFocusConfig();

  const firstSentence = sentences[0];
  const lastSentence = sentences[sentences.length - 1];
  const inIntroGap =
    introFocusDurationFrames > 0 &&
    frame < introFocusDurationFrames &&
    frame < firstSentence.startFrame;
  const inOutroGap =
    outroFocusDurationFrames > 0 &&
    frame > totalFrames - outroFocusDurationFrames &&
    frame > lastSentence.endFrame;

  const activeIdx = resolveActiveSentenceIndex(sentences, frame);
  const activeSentence = sentences[activeIdx];
  const prevSentence = activeIdx > 0 ? sentences[activeIdx - 1] : activeSentence;

  const activeCenter = getSentenceCenter(activeSentence);
  const prevCenter =
    activeIdx === 0 && firstSentence.startFrame > 0
      ? heroCenter
      : getSentenceCenter(prevSentence);

  let focusX = activeCenter.x;
  let focusY = activeCenter.y;
  let localFrame = Math.max(0, frame - activeSentence.startFrame);

  if (inIntroGap) {
    focusX = heroCenter.x;
    focusY = heroCenter.y;
    localFrame = frame;
  } else if (inOutroGap) {
    const outroStart = lastSentence.endFrame;
    focusX = interpolate(
      frame,
      [outroStart, outroStart + PAN_TRANSITION_FRAMES],
      [activeCenter.x, heroCenter.x],
      {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: Easing.out(Easing.cubic),
      },
    );
    focusY = interpolate(
      frame,
      [outroStart, outroStart + PAN_TRANSITION_FRAMES],
      [activeCenter.y, heroCenter.y],
      {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: Easing.out(Easing.cubic),
      },
    );
    localFrame = Math.max(0, frame - outroStart);
  } else {
    focusX = interpolate(
      frame,
      [
        activeSentence.startFrame,
        activeSentence.startFrame + PAN_TRANSITION_FRAMES,
      ],
      [prevCenter.x, activeCenter.x],
      {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: Easing.out(Easing.cubic),
      },
    );
    focusY = interpolate(
      frame,
      [
        activeSentence.startFrame,
        activeSentence.startFrame + PAN_TRANSITION_FRAMES,
      ],
      [prevCenter.y, activeCenter.y],
      {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: Easing.out(Easing.cubic),
      },
    );
  }

  const zoomSpring = spring({
    frame: localFrame,
    fps,
    config: {
      damping: 18,
      stiffness: 85,
      mass: 0.95,
    },
  });

  const hasHighlight =
    !inIntroGap &&
    !inOutroGap &&
    activeSentence.words.some((w) => w.highlight !== null);
  const targetScale = hasHighlight ? 1.12 : 1.07;
  const scale = interpolate(zoomSpring, [0, 1], [1.0, targetScale]);

  const driftX = Math.sin(frame / 45) * 8;
  const driftY = Math.cos(frame / 55) * 6;

  return (
    <AbsoluteFill
      style={{
        transform: `translate3d(${(width / 2 + driftX).toFixed(2)}px, ${(height / 2 + driftY).toFixed(2)}px, 0) scale(${scale.toFixed(4)}) translate3d(${(-focusX).toFixed(2)}px, ${(-focusY).toFixed(2)}px, 0)`,
        transformOrigin: '0 0',
        willChange: 'transform',
      }}
    >
      {children}
    </AbsoluteFill>
  );
};
