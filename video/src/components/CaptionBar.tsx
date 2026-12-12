import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import type { CaptionCue } from '../types';

interface CaptionBarProps {
  captions: CaptionCue[];
  audioStartFrame: number;
  audioFrames: number;
}

export const CaptionBar: React.FC<CaptionBarProps> = ({
  captions,
  audioStartFrame,
  audioFrames,
}) => {
  const frame = useCurrentFrame();
  if (!captions.length) return null;

  const relFrame = frame - audioStartFrame;
  const effectiveDuration = Math.max(30, audioFrames);

  // Find active cue based on progress through spoken beat
  let activeIndex = -1;
  for (let i = 0; i < captions.length; i += 1) {
    const startF = Math.round(captions[i].atRatio * effectiveDuration);
    const nextStartF =
      i + 1 < captions.length
        ? Math.round(captions[i + 1].atRatio * effectiveDuration)
        : effectiveDuration + 18;
    if (relFrame >= startF - 4 && relFrame < nextStartF) {
      activeIndex = i;
      break;
    }
  }

  if (activeIndex < 0) return null;

  const cue = captions[activeIndex];
  const cueStart = Math.round(cue.atRatio * effectiveDuration);
  const cueEnd =
    activeIndex + 1 < captions.length
      ? Math.round(captions[activeIndex + 1].atRatio * effectiveDuration)
      : effectiveDuration + 14;

  const opacity = interpolate(
    relFrame,
    [cueStart - 4, cueStart + 6, cueEnd - 8, cueEnd],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const translateY = interpolate(relFrame, [cueStart - 4, cueStart + 8], [10, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 34,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: 50,
        opacity,
        transform: `translateY(${translateY}px)`,
      }}
    >
      <div
        style={{
          maxWidth: 1220,
          padding: '13px 28px',
          borderRadius: 999,
          background: 'rgba(9, 14, 26, 0.84)',
          border: '1px solid rgba(148, 163, 184, 0.24)',
          boxShadow: '0 14px 40px rgba(0, 0, 0, 0.55)',
          backdropFilter: 'blur(12px)',
          color: '#F8FAFC',
          fontSize: 27,
          fontWeight: 600,
          letterSpacing: '-0.01em',
          lineHeight: 1.3,
          textAlign: 'center',
        }}
      >
        {cue.text}
      </div>
    </div>
  );
};
