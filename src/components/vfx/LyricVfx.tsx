import React from 'react';
import { interpolate, random, useCurrentFrame } from 'remotion';
import { hexToRgba } from '../../config/env';
import { getVfxConfig } from '../../config/vfx';
import type { VfxName } from '../../types/lyrics';

interface LyricVfxProps {
  text: string;
  effect: VfxName;
  wordIndex: number;
  localFrame: number;
  baseStyle: React.CSSProperties;
}

export const LyricVfx: React.FC<LyricVfxProps> = ({
  text,
  effect,
  wordIndex,
  localFrame,
  baseStyle,
}) => {
  const frame = useCurrentFrame();
  const vfx = getVfxConfig();

  if (effect === 'glow') {
    const { glow } = vfx;
    const pulse = 0.5 + 0.5 * Math.sin(localFrame * glow.pulseSpeed);
    const outerRadius = interpolate(
      pulse,
      [0, 1],
      [glow.outerRadiusMin, glow.outerRadiusMax],
    );
    const innerRadius = interpolate(
      pulse,
      [0, 1],
      [glow.innerRadiusMin, glow.innerRadiusMax],
    );
    return (
      <span
        style={{
          ...baseStyle,
          color: glow.color,
          textShadow: [
            `0 0 ${innerRadius}px ${hexToRgba(glow.shadowInnerColor, glow.opacityInner)}`,
            `0 0 ${outerRadius}px ${hexToRgba(glow.shadowOuterColor, glow.opacityOuter)}`,
            `0 0 ${outerRadius * 1.8}px ${hexToRgba(glow.shadowHaloColor, glow.opacityHalo)}`,
          ].join(', '),
          filter: `${baseStyle.filter ?? ''} drop-shadow(0 0 ${innerRadius}px ${hexToRgba(glow.shadowInnerColor, glow.opacityHalo + 0.15)})`.trim(),
        }}
      >
        {text}
      </span>
    );
  }

  if (effect === 'glitch') {
    const { glitch } = vfx;
    const burst = frame % 11 < 3 || localFrame < 4;
    const jitterX = burst
      ? (random(`glitch-x-${wordIndex}-${frame}`) - 0.5) * glitch.jitterX
      : 0;
    const jitterY = burst
      ? (random(`glitch-y-${wordIndex}-${frame}`) - 0.5) * glitch.jitterY
      : 0;
    const channelShift = burst
      ? glitch.channelShiftBurst +
        random(`glitch-c-${wordIndex}-${frame}`) * glitch.channelShiftRange
      : glitch.channelShiftBase;

    return (
      <span
        style={{
          position: 'relative',
          display: 'inline-block',
          transform: `translate(${jitterX}px, ${jitterY}px)`,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            ...baseStyle,
            position: 'absolute',
            left: 0,
            top: 0,
            color: glitch.channel1Color,
            opacity: burst ? glitch.opacityBurst : glitch.opacityIdle,
            transform: `translate(${-channelShift}px, ${-jitterY * 0.4}px)`,
            mixBlendMode: 'screen',
            textShadow: 'none',
          }}
        >
          {text}
        </span>
        <span
          aria-hidden="true"
          style={{
            ...baseStyle,
            position: 'absolute',
            left: 0,
            top: 0,
            color: glitch.channel2Color,
            opacity: burst ? glitch.opacityBurst : glitch.opacityIdle,
            transform: `translate(${channelShift}px, ${jitterY * 0.4}px)`,
            mixBlendMode: 'screen',
            textShadow: 'none',
          }}
        >
          {text}
        </span>
        <span
          style={{
            ...baseStyle,
            position: 'relative',
            color: glitch.textColor,
          }}
        >
          {text}
        </span>
      </span>
    );
  }

  if (effect === 'lens_flare') {
    const { lensFlare } = vfx;
    const flare = 0.5 + 0.5 * Math.sin(localFrame * 0.2);
    const streakWidth = interpolate(
      flare,
      [0, 1],
      [lensFlare.streakWidthMin, lensFlare.streakWidthMax],
    );
    const streakOpacity = interpolate(
      flare,
      [0, 1],
      [lensFlare.opacityMin, lensFlare.opacityMax],
    );

    return (
      <span style={{ position: 'relative', display: 'inline-block' }}>
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: streakWidth,
            height: lensFlare.streakHeight,
            transform: 'translate(-50%, -50%)',
            background: `linear-gradient(90deg, ${hexToRgba(lensFlare.streakColor, 0)} 0%, ${hexToRgba(lensFlare.streakColor, 0.95)} 50%, ${hexToRgba(lensFlare.streakColor, 0)} 100%)`,
            filter: `blur(${lensFlare.blur}px)`,
            opacity: streakOpacity,
            pointerEvents: 'none',
          }}
        />
        <span
          style={{
            ...baseStyle,
            position: 'relative',
            color: lensFlare.color,
            textShadow: `0 0 18px ${hexToRgba(lensFlare.streakColor, 0.95)}, 0 0 42px ${hexToRgba(lensFlare.haloColor, 0.85)}`,
          }}
        >
          {text}
        </span>
      </span>
    );
  }

  if (effect === 'light_leak') {
    const { lightLeak } = vfx;
    const leakWave = 0.5 + 0.5 * Math.sin(localFrame * 0.16);
    const sweepX = interpolate(
      localFrame,
      [0, 30],
      [-lightLeak.sweepPx, lightLeak.sweepPx],
      {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      },
    );
    const leakOpacity = interpolate(
      leakWave,
      [0, 1],
      [lightLeak.opacityMin, lightLeak.opacityMax],
    );

    return (
      <span style={{ position: 'relative', display: 'inline-block' }}>
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: lightLeak.width,
            height: lightLeak.height,
            transform: `translate(calc(-50% + ${sweepX.toFixed(1)}px), -50%)`,
            background: `radial-gradient(ellipse at center, ${hexToRgba(lightLeak.color1, 0.72)} 0%, ${hexToRgba(lightLeak.color2, 0.36)} 45%, ${hexToRgba(lightLeak.color2, 0)} 75%)`,
            filter: `blur(${lightLeak.blur}px)`,
            opacity: leakOpacity,
            mixBlendMode: 'screen',
            pointerEvents: 'none',
          }}
        />
        <span
          style={{
            ...baseStyle,
            position: 'relative',
            color: lightLeak.textColor,
            textShadow: `0 0 22px ${hexToRgba(lightLeak.color1, 0.92)}, 0 0 44px ${hexToRgba(lightLeak.color2, 0.65)}`,
          }}
        >
          {text}
        </span>
      </span>
    );
  }

  if (effect === 'blur') {
    // Dreamcore 'blur' focus pulse
    const { blur } = vfx;
    const wave = 0.5 + 0.5 * Math.sin(localFrame * 0.18);
    const extraBlur = interpolate(wave, [0, 1], [blur.min, blur.max]);
    const spacing = interpolate(
      wave,
      [0, 1],
      [blur.spacingMin, blur.spacingMax],
    );

    return (
      <span
        style={{
          ...baseStyle,
          color: blur.color,
          letterSpacing: `${spacing}em`,
          filter: `${baseStyle.filter ?? ''} blur(${extraBlur.toFixed(2)}px)`.trim(),
          textShadow: `0 0 ${blur.shadowInnerRadius}px ${hexToRgba(blur.shadowInnerColor, blur.opacityInner)}, 0 0 ${blur.shadowOuterRadius}px ${hexToRgba(blur.shadowOuterColor, blur.opacityOuter)}`,
        }}
      >
        {text}
      </span>
    );
  }

  // Fallback suave estilo glow para outros VFX customizados
  const { glow } = vfx;
  const fallbackPulse = 0.5 + 0.5 * Math.sin(localFrame * glow.pulseSpeed);
  const fallbackRadius = interpolate(
    fallbackPulse,
    [0, 1],
    [glow.innerRadiusMax, glow.outerRadiusMax * 0.8],
  );
  return (
    <span
      style={{
        ...baseStyle,
        color: glow.color,
        textShadow: `0 0 ${fallbackRadius}px ${hexToRgba(glow.shadowInnerColor, glow.opacityInner)}`,
      }}
    >
      {text}
    </span>
  );
};
