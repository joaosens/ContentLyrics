import React from 'react';
import {
  AbsoluteFill,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { LyricSentence, LyricWord } from '../../types/lyrics';
import {
  ESTABLISHING_FRAMES,
  WHIP_PAN_SPRING_CONFIG,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './constants';

interface CameraDynamicsProps {
  sentences: LyricSentence[];
  introOutroFocus: number[];
  totalFrames: number;
  children: React.ReactNode;
}

interface Point {
  x: number;
  y: number;
}

function getSentenceCenter(sentence: LyricSentence): Point {
  return {
    x: sentence.box_x + sentence.box_width / 2,
    y: sentence.box_y + sentence.box_height / 2,
  };
}

function resolveActiveSentenceIndex(
  sentences: LyricSentence[],
  frame: number,
): number {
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

function resolveActiveWord(
  sentence: LyricSentence,
  frame: number,
): LyricWord | null {
  if (sentence.words.length === 0) {
    return null;
  }

  for (let i = 0; i < sentence.words.length; i += 1) {
    const w = sentence.words[i];
    if (frame >= w.startFrame && frame <= w.endFrame) {
      return w;
    }
  }

  let latest = sentence.words[0];
  for (let i = 0; i < sentence.words.length; i += 1) {
    if (sentence.words[i].startFrame <= frame) {
      latest = sentence.words[i];
    } else {
      break;
    }
  }
  return latest;
}

export const CameraDynamics: React.FC<CameraDynamicsProps> = ({
  sentences,
  introOutroFocus,
  totalFrames,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  const [fx = 660, fy = 240, fw = 600, fh = 600] = introOutroFocus;
  const heroCenter: Point = {
    x: fx + fw / 2,
    y: fy + fh / 2,
  };

  const minCoverScale = Math.max(width / WORLD_WIDTH, height / WORLD_HEIGHT);
  const baseScale = Math.max(minCoverScale * 1.02, 1.8);
  const outroStart = Math.max(
    ESTABLISHING_FRAMES + 1,
    totalFrames - ESTABLISHING_FRAMES,
  );

  let rawFocusX = heroCenter.x;
  let rawFocusY = heroCenter.y;
  let scale = baseScale + 0.02;

  if (sentences.length > 0 && frame > ESTABLISHING_FRAMES) {
    if (frame >= outroStart) {
      const lastCenter = getSentenceCenter(sentences[sentences.length - 1]);
      const outroPan = spring({
        frame: Math.max(0, frame - outroStart),
        fps,
        config: WHIP_PAN_SPRING_CONFIG,
      });
      rawFocusX = lastCenter.x + (heroCenter.x - lastCenter.x) * outroPan;
      rawFocusY = lastCenter.y + (heroCenter.y - lastCenter.y) * outroPan;
      scale = baseScale + 0.02;
    } else {
      const whipInStart = ESTABLISHING_FRAMES + 1;
      const firstPostIntroIdx = resolveActiveSentenceIndex(
        sentences,
        whipInStart,
      );
      const activeIdx = resolveActiveSentenceIndex(sentences, frame);
      const activeSentence = sentences[activeIdx];
      const activeCenter = getSentenceCenter(activeSentence);

      const isInitialWhipIn = activeIdx <= firstPostIntroIdx;
      const fromCenter = isInitialWhipIn
        ? heroCenter
        : getSentenceCenter(sentences[activeIdx - 1]);
      const transitionStart = isInitialWhipIn
        ? whipInStart
        : activeSentence.startFrame;

      const whipPan = spring({
        frame: Math.max(0, frame - transitionStart),
        fps,
        config: WHIP_PAN_SPRING_CONFIG,
      });

      rawFocusX = fromCenter.x + (activeCenter.x - fromCenter.x) * whipPan;
      rawFocusY = fromCenter.y + (activeCenter.y - fromCenter.y) * whipPan;

      const activeWord = resolveActiveWord(activeSentence, frame);
      if (activeWord) {
        const wordZoomSpring = spring({
          frame: Math.max(0, frame - activeWord.startFrame),
          fps,
          config: WHIP_PAN_SPRING_CONFIG,
        });
        const zoomDelta = activeWord.highlight !== null ? 0.14 : 0.08;
        scale = baseScale + zoomDelta * wordZoomSpring;
      } else {
        scale = baseScale;
      }
    }
  }

  // Keep the 1920x1080 World covering the 1080x1920 Viewport without black bars
  const halfVisibleW = width / 2 / scale;
  const halfVisibleH = height / 2 / scale;
  const camX = Math.min(
    WORLD_WIDTH - halfVisibleW,
    Math.max(halfVisibleW, rawFocusX),
  );
  const camY = Math.min(
    WORLD_HEIGHT - halfVisibleH,
    Math.max(halfVisibleH, rawFocusY),
  );

  // Reverse transform: ViewportCenter - WorldFocus * Scale
  const translateX = width / 2 - camX * scale;
  const translateY = height / 2 - camY * scale;

  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: '#05040a' }}>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: WORLD_WIDTH,
          height: WORLD_HEIGHT,
          transformOrigin: '0 0',
          transform: `translate3d(${translateX.toFixed(2)}px, ${translateY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`,
          willChange: 'transform',
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
};
