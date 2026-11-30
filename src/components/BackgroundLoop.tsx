import React from 'react';
import {
  AbsoluteFill,
  Freeze,
  OffthreadVideo,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

interface BackgroundLoopProps {
  bgVideoFile: string;
  bgDurationInSeconds?: number;
  muted?: boolean;
}

export const BackgroundLoop: React.FC<BackgroundLoopProps> = ({
  bgVideoFile,
  bgDurationInSeconds = 4,
  muted = true,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const maxBgFrame = Math.max(1, Math.floor(bgDurationInSeconds * fps) - 1);
  const cycleLength = maxBgFrame * 2;
  const cyclePos = frame % cycleLength;
  const pingPongFrame =
    cyclePos <= maxBgFrame ? cyclePos : cycleLength - cyclePos;

  return (
    <AbsoluteFill style={{ backgroundColor: '#07060d', overflow: 'hidden' }}>
      <Freeze frame={pingPongFrame}>
        <OffthreadVideo
          src={staticFile(bgVideoFile)}
          muted={muted}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />
      </Freeze>
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(16, 10, 32, 0.14) 0%, rgba(5, 4, 12, 0.72) 100%)',
          pointerEvents: 'none',
        }}
      />
    </AbsoluteFill>
  );
};
