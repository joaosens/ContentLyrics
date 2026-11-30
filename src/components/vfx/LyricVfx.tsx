import React from 'react';
import { interpolate, random, useCurrentFrame } from 'remotion';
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

  if (effect === 'glow') {
    const pulse = 0.5 + 0.5 * Math.sin(localFrame * 0.22);
    const outerRadius = interpolate(pulse, [0, 1], [18, 38]);
    const innerRadius = interpolate(pulse, [0, 1], [6, 14]);
    return (
      <span
        style={{
          ...baseStyle,
          color: '#FFF7FA',
          textShadow: [
            `0 0 ${innerRadius}px rgba(255, 224, 240, 0.95)`,
            `0 0 ${outerRadius}px rgba(232, 168, 214, 0.85)`,
            `0 0 ${outerRadius * 1.8}px rgba(176, 118, 255, 0.55)`,
          ].join(', '),
          filter: `${baseStyle.filter ?? ''} drop-shadow(0 0 ${innerRadius}px rgba(255, 210, 235, 0.7))`.trim(),
        }}
      >
        {text}
      </span>
    );
  }

  if (effect === 'glitch') {
    const burst = frame % 11 < 3 || localFrame < 4;
    const jitterX = burst
      ? (random(`glitch-x-${wordIndex}-${frame}`) - 0.5) * 14
      : 0;
    const jitterY = burst
      ? (random(`glitch-y-${wordIndex}-${frame}`) - 0.5) * 6
      : 0;
    const channelShift = burst
      ? 3 + random(`glitch-c-${wordIndex}-${frame}`) * 5
      : 1.2;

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
            color: '#00F0FF',
            opacity: burst ? 0.72 : 0.28,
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
            color: '#FF2A85',
            opacity: burst ? 0.72 : 0.28,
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
            color: '#FDF8FF',
          }}
        >
          {text}
        </span>
      </span>
    );
  }

  if (effect === 'lens_flare') {
    const flare = 0.5 + 0.5 * Math.sin(localFrame * 0.2);
    const streakWidth = interpolate(flare, [0, 1], [140, 260]);
    const streakOpacity = interpolate(flare, [0, 1], [0.45, 0.9]);

    return (
      <span style={{ position: 'relative', display: 'inline-block' }}>
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: streakWidth,
            height: 6,
            transform: 'translate(-50%, -50%)',
            background:
              'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,235,245,0.95) 50%, rgba(255,255,255,0) 100%)',
            filter: 'blur(3px)',
            opacity: streakOpacity,
            pointerEvents: 'none',
          }}
        />
        <span
          style={{
            ...baseStyle,
            position: 'relative',
            color: '#FFF9FC',
            textShadow:
              '0 0 18px rgba(255, 240, 248, 0.95), 0 0 42px rgba(255, 196, 224, 0.85)',
          }}
        >
          {text}
        </span>
      </span>
    );
  }

  if (effect === 'light_leak') {
    const leakWave = 0.5 + 0.5 * Math.sin(localFrame * 0.16);
    const sweepX = interpolate(localFrame, [0, 30], [-45, 45], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const leakOpacity = interpolate(leakWave, [0, 1], [0.42, 0.88]);

    return (
      <span style={{ position: 'relative', display: 'inline-block' }}>
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: 240,
            height: 76,
            transform: `translate(calc(-50% + ${sweepX.toFixed(1)}px), -50%)`,
            background:
              'radial-gradient(ellipse at center, rgba(255, 198, 138, 0.72) 0%, rgba(255, 122, 168, 0.36) 45%, rgba(255, 122, 168, 0) 75%)',
            filter: 'blur(12px)',
            opacity: leakOpacity,
            mixBlendMode: 'screen',
            pointerEvents: 'none',
          }}
        />
        <span
          style={{
            ...baseStyle,
            position: 'relative',
            color: '#FFF6EC',
            textShadow:
              '0 0 22px rgba(255, 206, 152, 0.92), 0 0 44px rgba(255, 134, 178, 0.65)',
          }}
        >
          {text}
        </span>
      </span>
    );
  }

  if (effect === 'blur') {
    // Dreamcore 'blur' focus pulse
    const wave = 0.5 + 0.5 * Math.sin(localFrame * 0.18);
    const extraBlur = interpolate(wave, [0, 1], [0.8, 4.2]);
    const spacing = interpolate(wave, [0, 1], [0.03, 0.085]);

    return (
      <span
        style={{
          ...baseStyle,
          color: '#EAE2F8',
          letterSpacing: `${spacing}em`,
          filter: `${baseStyle.filter ?? ''} blur(${extraBlur.toFixed(2)}px)`.trim(),
          textShadow:
            '0 0 26px rgba(218, 198, 255, 0.72), 0 0 48px rgba(164, 136, 224, 0.42)',
        }}
      >
        {text}
      </span>
    );
  }

  // Fallback suave estilo glow para outros VFX customizados
  const fallbackPulse = 0.5 + 0.5 * Math.sin(localFrame * 0.22);
  const fallbackRadius = interpolate(fallbackPulse, [0, 1], [14, 30]);
  return (
    <span
      style={{
        ...baseStyle,
        color: '#FFF7FA',
        textShadow: `0 0 ${fallbackRadius}px rgba(255, 224, 240, 0.9)`,
      }}
    >
      {text}
    </span>
  );
};
