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
  BACKGROUND_PARALLAX_FACTOR,
  BREATHING_SCALE_AMPLITUDE,
  ESTABLISHING_FRAMES,
  INTRO_OUTRO_SCALE,
  MAX_CAMERA_SCALE,
  MIN_CAMERA_SCALE,
  SCALE_BOX_PADDING,
  WHIP_PAN_SPRING_CONFIG,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './constants';

interface CameraDynamicsProps {
  sentences: LyricSentence[];
  introOutroFocus: number[];
  totalFrames: number;
  background: React.ReactNode;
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
  const calculatedScale = viewportWidth / (boxW + SCALE_BOX_PADDING);
  return Math.max(MIN_CAMERA_SCALE, Math.min(calculatedScale, MAX_CAMERA_SCALE));
}

function clampCameraFocus(
  rawX: number,
  rawY: number,
  targetScale: number,
  viewportWidth: number,
  viewportHeight: number,
): { x: number; y: number } {
  const safeScale = Math.max(
    MIN_CAMERA_SCALE,
    viewportWidth / WORLD_WIDTH,
    viewportHeight / WORLD_HEIGHT,
    targetScale,
  );
  const cameraWidthInWorld = viewportWidth / safeScale;
  const cameraHeightInWorld = viewportHeight / safeScale;

  const minX = cameraWidthInWorld / 2;
  const maxX = WORLD_WIDTH - cameraWidthInWorld / 2;
  const minY = cameraHeightInWorld / 2;
  const maxY = WORLD_HEIGHT - cameraHeightInWorld / 2;

  return {
    x: Math.max(minX, Math.min(rawX, maxX)),
    y: Math.max(minY, Math.min(rawY, maxY)),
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
  viewportHeight: number,
  outroStart: number,
): CameraPose {
  const clampedHero = clampCameraFocus(
    heroCenter.x,
    heroCenter.y,
    INTRO_OUTRO_SCALE,
    viewportWidth,
    viewportHeight,
  );

  if (phase === 'intro' || sentences.length === 0) {
    return {
      targetX: clampedHero.x,
      targetY: clampedHero.y,
      targetScale: INTRO_OUTRO_SCALE,
      fromX: clampedHero.x,
      fromY: clampedHero.y,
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
    const lastScale = computeSentenceScale(lastSentence, viewportWidth);
    const lastRawCenter = getSentenceCenter(lastSentence);
    const lastClamped = clampCameraFocus(
      lastRawCenter.x,
      lastRawCenter.y,
      lastScale,
      viewportWidth,
      viewportHeight,
    );

    return {
      targetX: clampedHero.x,
      targetY: clampedHero.y,
      targetScale: INTRO_OUTRO_SCALE,
      fromX: lastClamped.x,
      fromY: lastClamped.y,
      fromScale: lastScale,
      transitionStartFrame: outroStart,
    };
  }

  const currentSentence = sentences[activeSentenceIdx];
  const targetScale = computeSentenceScale(currentSentence, viewportWidth);
  const currentRawCenter = getSentenceCenter(currentSentence);
  const clampedCurrent = clampCameraFocus(
    currentRawCenter.x,
    currentRawCenter.y,
    targetScale,
    viewportWidth,
    viewportHeight,
  );

  const firstPostIntroIdx = resolveActiveSentenceIndex(
    sentences,
    ESTABLISHING_FRAMES,
  );
  const isInitialWhipIn = activeSentenceIdx <= firstPostIntroIdx;

  if (isInitialWhipIn) {
    return {
      targetX: clampedCurrent.x,
      targetY: clampedCurrent.y,
      targetScale,
      fromX: clampedHero.x,
      fromY: clampedHero.y,
      fromScale: INTRO_OUTRO_SCALE,
      transitionStartFrame: ESTABLISHING_FRAMES,
    };
  }

  const prevSentence = sentences[activeSentenceIdx - 1];
  const prevScale = computeSentenceScale(prevSentence, viewportWidth);
  const prevRawCenter = getSentenceCenter(prevSentence);
  const clampedPrev = clampCameraFocus(
    prevRawCenter.x,
    prevRawCenter.y,
    prevScale,
    viewportWidth,
    viewportHeight,
  );

  return {
    targetX: clampedCurrent.x,
    targetY: clampedCurrent.y,
    targetScale,
    fromX: clampedPrev.x,
    fromY: clampedPrev.y,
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
  background,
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

  // Memoize clamped targets strictly by phase / active sentence (zero word-level shake)
  const pose = useMemo(
    () =>
      buildPoseForState(
        phase,
        activeSentenceIdx,
        sentences,
        heroCenter,
        width,
        height,
        outroStart,
      ),
    [
      phase,
      activeSentenceIdx,
      sentences,
      heroCenter,
      width,
      height,
      outroStart,
    ],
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
      height,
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
  const minCoverScale = Math.max(width / WORLD_WIDTH, height / WORLD_HEIGHT);
  const breathingScale = Math.sin(frame / 45) * BREATHING_SCALE_AMPLITUDE;
  const finalScale = Math.max(minCoverScale, animatedScale + breathingScale);
  const breathingX = Math.sin(frame / 50) * 5;
  const breathingY = Math.cos(frame / 40) * 5;

  const rawFinalX = width / 2 - animatedX * finalScale + breathingX;
  const rawFinalY = height / 2 - animatedY * finalScale + breathingY;

  // Hard viewport boundary clamp after breathing/overshoot so black bars never appear
  const minTranslateX = width - WORLD_WIDTH * finalScale;
  const minTranslateY = height - WORLD_HEIGHT * finalScale;
  const finalX = Math.min(0, Math.max(minTranslateX, rawFinalX));
  const finalY = Math.min(0, Math.max(minTranslateY, rawFinalY));

  // 3D Parallax layer decoupling: background moves slower than foreground lyrics
  const bgFinalX = Math.min(
    0,
    Math.max(minTranslateX, finalX * BACKGROUND_PARALLAX_FACTOR),
  );
  const bgFinalY = Math.min(
    0,
    Math.max(minTranslateY, finalY * BACKGROUND_PARALLAX_FACTOR),
  );
  const bgMotionBlur = Math.min(
    velocity * BACKGROUND_PARALLAX_FACTOR * 0.15,
    20,
  );

  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: '#05040a' }}>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: WORLD_WIDTH,
          height: WORLD_HEIGHT,
          zIndex: 1,
          transformOrigin: '0 0',
          transform: `translate3d(${bgFinalX.toFixed(2)}px, ${bgFinalY.toFixed(2)}px, 0) scale(${finalScale.toFixed(4)})`,
          filter:
            bgMotionBlur > 0.15
              ? `blur(${bgMotionBlur.toFixed(2)}px)`
              : undefined,
          willChange: 'transform, filter',
        }}
      >
        {background}
      </div>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: WORLD_WIDTH,
          height: WORLD_HEIGHT,
          zIndex: 10,
          pointerEvents: 'none',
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
