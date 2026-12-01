import { z } from 'zod';

export const HighlightTypeSchema = z.enum(['color', 'vfx']);
export const VfxNameSchema = z.string().min(1);

export const LyricHighlightSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('color'),
    value: z.string().regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/),
  }),
  z.object({
    type: z.literal('vfx'),
    value: VfxNameSchema,
  }),
]);

export const LyricWordSchema = z.object({
  index: z.number().int().nonnegative().optional(),
  word: z.string(),
  start: z.number().nonnegative().optional(),
  end: z.number().nonnegative().optional(),
  startFrame: z.number().int().nonnegative(),
  endFrame: z.number().int().positive(),
  highlight: LyricHighlightSchema.nullable().default(null),
});

export const LyricSentenceSchema = z.object({
  sentence_index: z.number().int().nonnegative().optional(),
  text: z.string(),
  startFrame: z.number().int().nonnegative(),
  endFrame: z.number().int().positive(),
  box_x: z.number(),
  box_y: z.number(),
  box_w: z.number().positive().optional(),
  box_h: z.number().positive().optional(),
  box_width: z.number().positive().optional(),
  box_height: z.number().positive().optional(),
  words: z.array(LyricWordSchema).min(1),
});

export const MeowvibesiaPropsSchema = z.object({
  audio_file: z.string().min(1),
  bg_video_file: z.string().min(1).default('bg.mp4'),
  is_muted: z.boolean().default(true),
  total_duration_ms: z.number().nonnegative(),
  total_frames: z.number().int().positive(),
  intro_outro_focus: z.array(z.number()).length(4),
  sentences: z.array(LyricSentenceSchema).min(1),
  enable_strobe: z.boolean().default(true),
  strobe_intensity: z.number().min(0).max(1).default(0.3),
  energy_peaks: z.array(z.number().int().nonnegative()).default([]),
  fade_out_frames: z.number().int().nonnegative().default(0),
});

export type VfxName = z.infer<typeof VfxNameSchema>;
export type LyricHighlight = z.infer<typeof LyricHighlightSchema>;
export type LyricWord = z.infer<typeof LyricWordSchema>;
export type LyricSentence = z.infer<typeof LyricSentenceSchema>;
export type MeowvibesiaProps = z.infer<typeof MeowvibesiaPropsSchema>;

export function getSentenceBoxSize(sentence: LyricSentence): {
  width: number;
  height: number;
} {
  return {
    width: sentence.box_w ?? sentence.box_width ?? 600,
    height: sentence.box_h ?? sentence.box_height ?? 250,
  };
}
