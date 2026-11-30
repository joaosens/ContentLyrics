import React, { useMemo, useRef } from 'react';
import {
  AbsoluteFill,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  getSentenceBoxSize,
  type LyricSentence,
} from '../../types/lyrics';
import {
  ESTABLISHING_FRAMES,
  INTRO_OUTRO_SCALE,
  MAX_CAMERA_SCALE,
  MIN_CAMERA_SCALE,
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

type CameraPhase = 'intro' | 'sentence' | 'outro';

interface CameraPose {
  targetX: number;
  targetY: number;
  targetScale: number;
  fromX: number;
  fromY: number;
  fromScale: number;
  transitionStartFrame: number;
}

function getSentenceCenter(sentence: LyricSentence): { x: number; y: number } {
  const { width, height } = getSentenceBoxSize(sentence);
  return {
    x: sentence.box_x + width / 2,
    y: sentence.box_y + height / 2,
  };
}

function computeSentenceScale(
  sentence: LyricSentence,
  viewportWidth: number,
): number {
  const { width: boxW } = getSentenceBoxSize(sentence);
  const rawScale = viewportWidth / (boxW + 200);
  return Math.min(MAX_CAMERA_SCALE, Math.max(MIN_CAMERA_SCALE, rawScale));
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

function resolvePhaseAndSentence(
  frame: number,
  sentences: LyricSentence[],
  outroStart: number,
): { phase: CameraPhase; activeSentenceIdx: number } {
  if (sentences.length === 0 || frame < ESTABLISHING_FRAMES) {
    return { phase: 'intro', activeSentenceIdx: -1 };
  }
  if (frame >= outroStart) {
    return { phase: 'outro', activeSentenceIdx: -1 };
  }
  return {
    phase: 'sentence',
    activeSentenceIdx: resolveActiveSentenceIndex(sentences, frame),
  };
}

function buildPoseForState(
  phase: CameraPhase,
  activeSentenceIdx: number,
  sentences: LyricSentence[],
  heroCenter: { x: number; y: number },
  viewportWidth: number,
  outroStart: number,
): CameraPose {
  if (phase === 'intro' || sentences.length === 0) {
    return {
      targetX: heroCenter.x,
      targetY: heroCenter.y,
      targetScale: INTRO_OUTRO_SCALE,
      fromX: heroCenter.x,
      fromY: heroCenter.y,
      fromScale: INTRO_OUTRO_SCALE,
      transitionStartFrame: 0,
    };
  }

  if (phase === 'outro') {
    const lastIdx = resolveActiveSentenceIndex(
      sentences,
      Math.max(ESTABLISHING_FRAMES, outroStart - 1),
    );
    const lastSentence = sentences[lastIdx];
    const lastCenter = getSentenceCenter(lastSentence);
    const lastScale = computeSentenceScale(lastSentence, viewportWidth);
    return {
      targetX: heroCenter.x,
      targetY: heroCenter.y,
      targetScale: INTRO_OUTRO_SCALE,
      fromX: lastCenter.x,
      fromY: lastCenter.y,
      fromScale: lastScale,
      transitionStartFrame: outroStart,
    };
  }

  const currentSentence = sentences[activeSentenceIdx];
  const currentCenter = getSentenceCenter(currentSentence);
  const targetScale = computeSentenceScale(currentSentence, viewportWidth);

  const firstPostIntroIdx = resolveActiveSentenceIndex(
    sentences,
    ESTABLISHING_FRAMES,
  );
  const isInitialWhipIn = activeSentenceIdx <= firstPostIntroIdx;

  if (isInitialWhipIn) {
    return {
      targetX: currentCenter.x,
      targetY: currentCenter.y,
      targetScale,
      fromX: heroCenter.x,
      fromY: heroCenter.y,
      fromScale: INTRO_OUTRO_SCALE,
      transitionStartFrame: ESTABLISHING_FRAMES,
    };
  }

  const prevSentence = sentences[activeSentenceIdx - 1];
  const prevCenter = getSentenceCenter(prevSentence);
  const prevScale = computeSentenceScale(prevSentence, viewportWidth);

  return {
    targetX: currentCenter.x,
    targetY: currentCenter.y,
    targetScale,
    fromX: prevCenter.x,
    fromY: prevCenter.y,
    fromScale: prevScale,
    transitionStartFrame: currentSentence.startFrame,
  };
}

function evaluateSpringValues(
  frame: number,
  fps: number,
  pose: CameraPose,
  viewportWidth: number,
  viewportHeight: number,
): {
  animatedX: number;
  animatedY: number;
  animatedScale: number;
  translateX: number;
  translateY: number;
} {
  const springValue =
    pose.transitionStartFrame === 0 &&
    pose.fromX === pose.targetX &&
    pose.fromY === pose.targetY &&
    pose.fromScale === pose.targetScale
      ? 1
      : spring({
          frame: Math.max(0, frame - pose.transitionStartFrame),
          fps,
          config: WHIP_PAN_SPRING_CONFIG,
        });

  const animatedX = pose.fromX + (pose.targetX - pose.fromX) * springValue;
  const animatedY = pose.fromY + (pose.targetY - pose.fromY) * springValue;
  const animatedScale =
    pose.fromScale + (pose.targetScale - pose.fromScale) * springValue;

  const translateX = viewportWidth / 2 - animatedX * animatedScale;
  const translateY = viewportHeight / 2 - animatedY * animatedScale;

  return {
    animatedX,
    animatedY,
    animatedScale,
    translateX,
    translateY,
  };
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
  const heroCenter = useMemo(
    () => ({ x: fx + fw / 2, y: fy + fh / 2 }),
    [fx, fy, fw, fh],
  );

  const outroStart = Math.max(
    ESTABLISHING_FRAMES,
    totalFrames - ESTABLISHING_FRAMES,
  );

  const { phase, activeSentenceIdx } = resolvePhaseAndSentence(
    frame,
    sentences,
    outroStart,
  );

  // Memoize target coordinates & Z-scale strictly by phase / active sentence (zero word-level shake)
  const pose = useMemo(
    () =>
      buildPoseForState(
        phase,
        activeSentenceIdx,
        sentences,
        heroCenter,
        width,
        outroStart,
      ),
    [phase, activeSentenceIdx, sentences, heroCenter, width, outroStart],
  );

  const {
    animatedX,
    animatedY,
    animatedScale,
    translateX: currentTranslateX,
    translateY: currentTranslateY,
  } = evaluateSpringValues(frame, fps, pose, width, height);

  // Velocity-Based Motion Blur using useRef with deterministic fallback on non-sequential renders
  const lastFrameRef = useRef<number | null>(null);
  const lastXRef = useRef<number>(currentTranslateX);
  const lastYRef = useRef<number>(currentTranslateY);

  let prevX = lastXRef.current;
  let prevY = lastYRef.current;

  if (lastFrameRef.current !== frame - 1) {
    const prevFrame = Math.max(0, frame - 1);
    const prevState = resolvePhaseAndSentence(prevFrame, sentences, outroStart);
    const prevPose = buildPoseForState(
      prevState.phase,
      prevState.activeSentenceIdx,
      sentences,
      heroCenter,
      width,
      outroStart,
    );
    const prevEvaluated = evaluateSpringValues(
      prevFrame,
      fps,
      prevPose,
      width,
      height,
    );
    prevX = prevEvaluated.translateX;
    prevY = prevEvaluated.translateY;
  }

  const deltaX = Math.abs(currentTranslateX - prevX);
  const deltaY = Math.abs(currentTranslateY - prevY);
  const velocity = deltaX + deltaY;
  const motionBlur = Math.min(velocity * 0.15, 20);

  lastFrameRef.current = frame;
  lastXRef.current = currentTranslateX;
  lastYRef.current = currentTranslateY;

  // Cinematic Drift (subtle organic breathing & handheld micro-drift)
  const breathingScale = Math.sin(frame / 45) * 0.03;
  const finalScale = Math.max(
    MIN_CAMERA_SCALE,
    animatedScale + breathingScale,
  );
  const breathingX = Math.sin(frame / 50) * 5;
  const breathingY = Math.cos(frame / 40) * 5;

  const finalX = width / 2 - animatedX * finalScale + breathingX;
  const finalY = height / 2 - animatedY * finalScale + breathingY;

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
          transform: `translate3d(${finalX.toFixed(2)}px, ${finalY.toFixed(2)}px, 0) scale(${finalScale.toFixed(4)})`,
          filter:
            motionBlur > 0.15 ? `blur(${motionBlur.toFixed(2)}px)` : undefined,
          willChange: 'transform, filter',
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
};
