import { getSentenceBoxSize, type LyricSentence } from '../types/lyrics';

export const MAX_STACK_SIZE = 2;
export const STACK_GAP_PX = 24;

export interface StackedSentence {
  sentence: LyricSentence;
  originalIndex: number;
  stackedBoxX: number;
  stackedBoxY: number;
  boxW: number;
  boxH: number;
}

export interface SentenceGroup {
  groupIndex: number;
  startFrame: number;
  endFrame: number;
  box_x: number;
  box_y: number;
  box_w: number;
  box_h: number;
  centerX: number;
  centerY: number;
  sentences: StackedSentence[];
}

interface RawSentenceEntry {
  sentence: LyricSentence;
  originalIndex: number;
  boxW: number;
  boxH: number;
}

/**
 * Group strictly overlapping sentences (startFrame < group.endFrame) capped at MAX_STACK_SIZE,
 * stack collided sentences vertically along the Y axis, and compute the group's bounding box.
 */
export function groupCollidingSentences(
  sentences: readonly LyricSentence[],
  worldWidth = 1920,
  worldHeight = 1080,
): SentenceGroup[] {
  if (sentences.length === 0) {
    return [];
  }

  const orderedEntries: RawSentenceEntry[] = sentences
    .map((sentence, originalIndex) => {
      const { width, height } = getSentenceBoxSize(sentence);
      return {
        sentence,
        originalIndex,
        boxW: width,
        boxH: height,
      };
    })
    .sort((a, b) =>
      a.sentence.startFrame !== b.sentence.startFrame
        ? a.sentence.startFrame - b.sentence.startFrame
        : a.originalIndex - b.originalIndex,
    );

  const rawGroups = orderedEntries.reduce<
    Array<{ startFrame: number; endFrame: number; entries: RawSentenceEntry[] }>
  >((acc, entry) => {
    const lastGroup = acc[acc.length - 1];
    if (
      lastGroup &&
      lastGroup.entries.length < MAX_STACK_SIZE &&
      entry.sentence.startFrame < lastGroup.endFrame
    ) {
      lastGroup.entries.push(entry);
      lastGroup.endFrame = Math.max(lastGroup.endFrame, entry.sentence.endFrame);
      return acc;
    }

    acc.push({
      startFrame: entry.sentence.startFrame,
      endFrame: entry.sentence.endFrame,
      entries: [entry],
    });
    return acc;
  }, []);

  return rawGroups.map((rawGroup, groupIndex) => {
    const first = rawGroup.entries[0].sentence;
    const groupW = Math.max(...rawGroup.entries.map((entry) => entry.boxW));
    const groupH =
      rawGroup.entries.reduce((sum, entry) => sum + entry.boxH, 0) +
      STACK_GAP_PX * Math.max(0, rawGroup.entries.length - 1);

    const maxAnchorX = Math.max(0, worldWidth - groupW);
    const maxAnchorY = Math.max(0, worldHeight - groupH);
    const anchorX = Math.max(0, Math.min(first.box_x, maxAnchorX));
    const anchorY = Math.max(0, Math.min(first.box_y, maxAnchorY));

    let cursorY = anchorY;
    const stackedSentences: StackedSentence[] = rawGroup.entries.map((entry) => {
      const stacked: StackedSentence = {
        sentence: entry.sentence,
        originalIndex: entry.originalIndex,
        stackedBoxX: anchorX,
        stackedBoxY: cursorY,
        boxW: entry.boxW,
        boxH: entry.boxH,
      };
      cursorY += entry.boxH + STACK_GAP_PX;
      return stacked;
    });

    return {
      groupIndex,
      startFrame: rawGroup.startFrame,
      endFrame: rawGroup.endFrame,
      box_x: anchorX,
      box_y: anchorY,
      box_w: groupW,
      box_h: groupH,
      centerX: anchorX + groupW / 2,
      centerY: anchorY + groupH / 2,
      sentences: stackedSentences,
    };
  });
}
