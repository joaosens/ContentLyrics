import React, { useMemo, useRef } from 'react';
import {
  AbsoluteFill,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { getCameraFocusConfig } from '../../config/camera';
import { type LyricSentence } from '../../types/lyrics';
import {
  groupCollidingSentences,
  type SentenceGroup,
} from '../../utils/sentenceStacking';
import {
  BACKGROUND_PARALLAX_FACTOR,
  BREATHING_SCALE_AMPLITUDE,
  INTRO_OUTRO_SCALE,
  MAX_CAMERA_SCALE,
  MAX_TRANSIT_FRAMES,
  MIN_CAMERA_SCALE,
  MIN_TRANSIT_FRAMES,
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
  transitDuration: number;
}

function getGroupCenter(group: SentenceGroup): { x: number; y: number } {
  return {
    x: group.centerX,
    y: group.centerY,
  };
}

function computeGroupScale(
  group: SentenceGroup,
  viewportWidth: number,
  viewportHeight: number,
): number {
  const scaleByWidth = viewportWidth / (group.box_w + SCALE_BOX_PADDING);
  const scaleByHeight =
    viewportHeight / (group.box_h + SCALE_BOX_PADDING * 2);
  const calculatedScale = Math.min(scaleByWidth, scaleByHeight);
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

function resolveActiveGroupIndex(
  groups: SentenceGroup[],
  frame: number,
): number {
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    const g = groups[i];
    if (frame >= g.startFrame && frame <= g.endFrame) {
      return i;
    }
  }

  let latestStarted = 0;
  for (let i = 0; i < groups.length; i += 1) {
    if (groups[i].startFrame <= frame) {
      latestStarted = i;
    } else {
      break;
    }
  }
  return latestStarted;
}

function resolvePhaseAndGroup(
  frame: number,
  groups: SentenceGroup[],
  introFocusFrames: number,
  outroStart: number,
): { phase: CameraPhase; activeGroupIdx: number } {
  if (groups.length === 0 || (introFocusFrames > 0 && frame < introFocusFrames)) {
    return { phase: 'intro', activeGroupIdx: -1 };
  }
  if (frame >= outroStart) {
    return { phase: 'outro', activeGroupIdx: -1 };
  }
  return {
    phase: 'sentence',
    activeGroupIdx: resolveActiveGroupIndex(groups, frame),
  };
}

function buildPoseForState(
  phase: CameraPhase,
  activeGroupIdx: number,
  groups: SentenceGroup[],
  heroCenter: { x: number; y: number },
  viewportWidth: number,
  viewportHeight: number,
  introFocusFrames: number,
  outroStart: number,
): CameraPose {
  const clampedHero = clampCameraFocus(
    heroCenter.x,
    heroCenter.y,
    INTRO_OUTRO_SCALE,
    viewportWidth,
    viewportHeight,
  );

  if (phase === 'intro' || groups.length === 0) {
    return {
      targetX: clampedHero.x,
      targetY: clampedHero.y,
      targetScale: INTRO_OUTRO_SCALE,
      fromX: clampedHero.x,
      fromY: clampedHero.y,
      fromScale: INTRO_OUTRO_SCALE,
      transitionStartFrame: 0,
      transitDuration: MIN_TRANSIT_FRAMES,
    };
  }

  if (phase === 'outro') {
    const lastIdx = resolveActiveGroupIndex(
      groups,
      Math.max(introFocusFrames, outroStart - 1),
    );
    const lastGroup = groups[lastIdx];
    const lastScale = computeGroupScale(
      lastGroup,
      viewportWidth,
      viewportHeight,
    );
    const lastRawCenter = getGroupCenter(lastGroup);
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
      transitDuration: 24,
    };
  }

  const currentGroup = groups[activeGroupIdx];
  const targetScale = computeGroupScale(
    currentGroup,
    viewportWidth,
    viewportHeight,
  );
  const currentRawCenter = getGroupCenter(currentGroup);
  const clampedCurrent = clampCameraFocus(
    currentRawCenter.x,
    currentRawCenter.y,
    targetScale,
    viewportWidth,
    viewportHeight,
  );

  const firstPostIntroIdx = resolveActiveGroupIndex(groups, introFocusFrames);
  const isInitialWhipIn = activeGroupIdx <= firstPostIntroIdx;

  if (isInitialWhipIn && introFocusFrames > 0) {
    return {
      targetX: clampedCurrent.x,
      targetY: clampedCurrent.y,
      targetScale,
      fromX: clampedHero.x,
      fromY: clampedHero.y,
      fromScale: INTRO_OUTRO_SCALE,
      transitionStartFrame: introFocusFrames,
      transitDuration: 24,
    };
  }

  if (isInitialWhipIn) {
    return {
      targetX: clampedCurrent.x,
      targetY: clampedCurrent.y,
      targetScale,
      fromX: clampedCurrent.x,
      fromY: clampedCurrent.y,
      fromScale: targetScale,
      transitionStartFrame: 0,
      transitDuration: MIN_TRANSIT_FRAMES,
    };
  }

  const prevGroup = groups[activeGroupIdx - 1];
  const prevScale = computeGroupScale(
    prevGroup,
    viewportWidth,
    viewportHeight,
  );
  const prevRawCenter = getGroupCenter(prevGroup);
  const clampedPrev = clampCameraFocus(
    prevRawCenter.x,
    prevRawCenter.y,
    prevScale,
    viewportWidth,
    viewportHeight,
  );

  const rawGap = currentGroup.startFrame - prevGroup.endFrame;
  const transitDuration = Math.max(
    MIN_TRANSIT_FRAMES,
    Math.min(rawGap, MAX_TRANSIT_FRAMES),
  );

  return {
    targetX: clampedCurrent.x,
    targetY: clampedCurrent.y,
    targetScale,
    fromX: clampedPrev.x,
    fromY: clampedPrev.y,
    fromScale: prevScale,
    transitionStartFrame: currentGroup.startFrame,
    transitDuration,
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
          durationInFrames: Math.max(MIN_TRANSIT_FRAMES, pose.transitDuration),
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

  const { introFocusDurationFrames, outroFocusDurationFrames } =
    getCameraFocusConfig();

  const outroStart =
    outroFocusDurationFrames > 0
      ? Math.max(
          introFocusDurationFrames,
          totalFrames - outroFocusDurationFrames,
        )
      : totalFrames;

  const groups = useMemo(
    () => groupCollidingSentences(sentences, WORLD_WIDTH, WORLD_HEIGHT),
    [sentences],
  );

  const { phase, activeGroupIdx } = resolvePhaseAndGroup(
    frame,
    groups,
    introFocusDurationFrames,
    outroStart,
  );

  // Memoize clamped targets strictly by phase / SentenceGroup (WhipPan Lock across collided sentences)
  const pose = useMemo(
    () =>
      buildPoseForState(
        phase,
        activeGroupIdx,
        groups,
        heroCenter,
        width,
        height,
        introFocusDurationFrames,
        outroStart,
      ),
    [
      phase,
      activeGroupIdx,
      groups,
      heroCenter,
      width,
      height,
      introFocusDurationFrames,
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
    const prevState = resolvePhaseAndGroup(
      prevFrame,
      groups,
      introFocusDurationFrames,
      outroStart,
    );
    const prevPose = buildPoseForState(
      prevState.phase,
      prevState.activeGroupIdx,
      groups,
      heroCenter,
      width,
      height,
      introFocusDurationFrames,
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
