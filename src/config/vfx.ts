import { readEnvHexColor, readEnvNumber } from './env';

export interface GlowVfxConfig {
  color: string;
  shadowInnerColor: string;
  shadowOuterColor: string;
  shadowHaloColor: string;
  innerRadiusMin: number;
  innerRadiusMax: number;
  outerRadiusMin: number;
  outerRadiusMax: number;
  opacityInner: number;
  opacityOuter: number;
  opacityHalo: number;
  pulseSpeed: number;
}

export interface LightLeakVfxConfig {
  textColor: string;
  color1: string;
  color2: string;
  blur: number;
  opacityMin: number;
  opacityMax: number;
  width: number;
  height: number;
  sweepPx: number;
}

export interface LensFlareVfxConfig {
  color: string;
  streakColor: string;
  haloColor: string;
  streakWidthMin: number;
  streakWidthMax: number;
  streakHeight: number;
  blur: number;
  opacityMin: number;
  opacityMax: number;
}

export interface BlurVfxConfig {
  color: string;
  shadowInnerColor: string;
  shadowOuterColor: string;
  min: number;
  max: number;
  spacingMin: number;
  spacingMax: number;
  shadowInnerRadius: number;
  shadowOuterRadius: number;
  opacityInner: number;
  opacityOuter: number;
}

export interface GlitchVfxConfig {
  textColor: string;
  channel1Color: string;
  channel2Color: string;
  jitterX: number;
  jitterY: number;
  channelShiftBase: number;
  channelShiftBurst: number;
  channelShiftRange: number;
  opacityBurst: number;
  opacityIdle: number;
}

export interface VfxConfig {
  glow: GlowVfxConfig;
  lightLeak: LightLeakVfxConfig;
  lensFlare: LensFlareVfxConfig;
  blur: BlurVfxConfig;
  glitch: GlitchVfxConfig;
}

/**
 * Read calibration parameters for all LyricVfx effects from `.env` with safe fallbacks.
 */
export function getVfxConfig(): VfxConfig {
  const glowInnerRadiusMin = readEnvNumber('VFX_GLOW_INNER_RADIUS_MIN', 6, 0);
  const glowInnerRadiusMax = Math.max(
    glowInnerRadiusMin,
    readEnvNumber('VFX_GLOW_INNER_RADIUS_MAX', 14, 0),
  );
  const glowOuterRadiusMin = readEnvNumber(
    'VFX_GLOW_OUTER_RADIUS_MIN',
    18,
    0,
  );
  const glowOuterRadiusMax = Math.max(
    glowOuterRadiusMin,
    readEnvNumber('VFX_GLOW_OUTER_RADIUS_MAX', 38, 0),
  );

  const leakOpacityMin = readEnvNumber(
    'VFX_LIGHT_LEAK_OPACITY_MIN',
    0.42,
    0,
    1,
  );
  const leakOpacityMax = Math.max(
    leakOpacityMin,
    readEnvNumber('VFX_LIGHT_LEAK_OPACITY_MAX', 0.88, 0, 1),
  );

  const flareWidthMin = readEnvNumber(
    'VFX_LENS_FLARE_STREAK_WIDTH_MIN',
    140,
    0,
  );
  const flareWidthMax = Math.max(
    flareWidthMin,
    readEnvNumber('VFX_LENS_FLARE_STREAK_WIDTH_MAX', 260, 0),
  );
  const flareOpacityMin = readEnvNumber(
    'VFX_LENS_FLARE_OPACITY_MIN',
    0.45,
    0,
    1,
  );
  const flareOpacityMax = Math.max(
    flareOpacityMin,
    readEnvNumber('VFX_LENS_FLARE_OPACITY_MAX', 0.9, 0, 1),
  );

  const blurMin = readEnvNumber('VFX_BLUR_MIN', 0.8, 0);
  const blurMax = Math.max(blurMin, readEnvNumber('VFX_BLUR_MAX', 4.2, 0));
  const spacingMin = readEnvNumber('VFX_BLUR_SPACING_MIN', 0.03, 0);
  const spacingMax = Math.max(
    spacingMin,
    readEnvNumber('VFX_BLUR_SPACING_MAX', 0.085, 0),
  );

  return {
    glow: {
      color: readEnvHexColor('VFX_GLOW_COLOR', '#FFF7FA'),
      shadowInnerColor: readEnvHexColor(
        'VFX_GLOW_SHADOW_INNER_COLOR',
        '#FFE0F0',
      ),
      shadowOuterColor: readEnvHexColor(
        'VFX_GLOW_SHADOW_OUTER_COLOR',
        '#E8A8D6',
      ),
      shadowHaloColor: readEnvHexColor(
        'VFX_GLOW_SHADOW_HALO_COLOR',
        '#B076FF',
      ),
      innerRadiusMin: glowInnerRadiusMin,
      innerRadiusMax: glowInnerRadiusMax,
      outerRadiusMin: glowOuterRadiusMin,
      outerRadiusMax: glowOuterRadiusMax,
      opacityInner: readEnvNumber('VFX_GLOW_OPACITY_INNER', 0.95, 0, 1),
      opacityOuter: readEnvNumber('VFX_GLOW_OPACITY_OUTER', 0.85, 0, 1),
      opacityHalo: readEnvNumber('VFX_GLOW_OPACITY_HALO', 0.55, 0, 1),
      pulseSpeed: readEnvNumber('VFX_GLOW_PULSE_SPEED', 0.22, 0),
    },
    lightLeak: {
      textColor: readEnvHexColor('VFX_LIGHT_LEAK_TEXT_COLOR', '#FFF6EC'),
      color1: readEnvHexColor('VFX_LIGHT_LEAK_COLOR_1', '#FF8C00'),
      color2: readEnvHexColor('VFX_LIGHT_LEAK_COLOR_2', '#FF1493'),
      blur: readEnvNumber('VFX_LIGHT_LEAK_BLUR', 12, 0),
      opacityMin: leakOpacityMin,
      opacityMax: leakOpacityMax,
      width: readEnvNumber('VFX_LIGHT_LEAK_WIDTH', 240, 10),
      height: readEnvNumber('VFX_LIGHT_LEAK_HEIGHT', 76, 10),
      sweepPx: readEnvNumber('VFX_LIGHT_LEAK_SWEEP_PX', 45, 0),
    },
    lensFlare: {
      color: readEnvHexColor('VFX_LENS_FLARE_COLOR', '#FFF9FC'),
      streakColor: readEnvHexColor('VFX_LENS_FLARE_STREAK_COLOR', '#FFEBF5'),
      haloColor: readEnvHexColor('VFX_LENS_FLARE_HALO_COLOR', '#FFC4E0'),
      streakWidthMin: flareWidthMin,
      streakWidthMax: flareWidthMax,
      streakHeight: readEnvNumber('VFX_LENS_FLARE_STREAK_HEIGHT', 6, 1),
      blur: readEnvNumber('VFX_LENS_FLARE_BLUR', 3, 0),
      opacityMin: flareOpacityMin,
      opacityMax: flareOpacityMax,
    },
    blur: {
      color: readEnvHexColor('VFX_BLUR_COLOR', '#EAE2F8'),
      shadowInnerColor: readEnvHexColor(
        'VFX_BLUR_SHADOW_INNER_COLOR',
        '#DAC6FF',
      ),
      shadowOuterColor: readEnvHexColor(
        'VFX_BLUR_SHADOW_OUTER_COLOR',
        '#A488E0',
      ),
      min: blurMin,
      max: blurMax,
      spacingMin,
      spacingMax,
      shadowInnerRadius: readEnvNumber('VFX_BLUR_SHADOW_INNER_RADIUS', 26, 0),
      shadowOuterRadius: readEnvNumber('VFX_BLUR_SHADOW_OUTER_RADIUS', 48, 0),
      opacityInner: readEnvNumber('VFX_BLUR_OPACITY_INNER', 0.72, 0, 1),
      opacityOuter: readEnvNumber('VFX_BLUR_OPACITY_OUTER', 0.42, 0, 1),
    },
    glitch: {
      textColor: readEnvHexColor('VFX_GLITCH_TEXT_COLOR', '#FDF8FF'),
      channel1Color: readEnvHexColor('VFX_GLITCH_CHANNEL_1_COLOR', '#00F0FF'),
      channel2Color: readEnvHexColor('VFX_GLITCH_CHANNEL_2_COLOR', '#FF2A85'),
      jitterX: readEnvNumber('VFX_GLITCH_JITTER_X', 14, 0),
      jitterY: readEnvNumber('VFX_GLITCH_JITTER_Y', 6, 0),
      channelShiftBase: readEnvNumber('VFX_GLITCH_CHANNEL_SHIFT_BASE', 1.2, 0),
      channelShiftBurst: readEnvNumber('VFX_GLITCH_CHANNEL_SHIFT_BURST', 3, 0),
      channelShiftRange: readEnvNumber('VFX_GLITCH_CHANNEL_SHIFT_RANGE', 5, 0),
      opacityBurst: readEnvNumber('VFX_GLITCH_OPACITY_BURST', 0.72, 0, 1),
      opacityIdle: readEnvNumber('VFX_GLITCH_OPACITY_IDLE', 0.28, 0, 1),
    },
  };
}
