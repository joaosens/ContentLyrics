import { z } from 'zod';

export const HighlightTypeSchema = z.enum(['color', 'vfx']);
export const VfxNameSchema = z.enum(['glow', 'glitch', 'blur']);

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
  index: z.number().int().nonnegative(),
  word: z.string(),
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
  startFrame: z.number().int().nonnegative(),
  endFrame: z.number().int().positive(),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  highlight: LyricHighlightSchema.nullable().default(null),
});

export const MeowvibesiaPropsSchema = z.object({
  fps: z.number().int().positive().default(30),
  durationInFrames: z.number().int().positive(),
  audioFile: z.string().min(1),
  bgVideoFile: z.string().min(1),
  bgDurationInSeconds: z.number().positive().default(4),
  words: z.array(LyricWordSchema).min(1),
});

export type VfxName = z.infer<typeof VfxNameSchema>;
export type LyricHighlight = z.infer<typeof LyricHighlightSchema>;
export type LyricWord = z.infer<typeof LyricWordSchema>;
export type MeowvibesiaProps = z.infer<typeof MeowvibesiaPropsSchema>;
