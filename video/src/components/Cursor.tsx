import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';

interface CursorProps {
  x: number;
  y: number;
  opacity?: number;
  clickAtFrame?: number;
  accentColor?: string;
}

export const Cursor: React.FC<CursorProps> = ({
  x,
  y,
  opacity = 1,
  clickAtFrame,
  accentColor = '#34D399',
}) => {
  const frame = useCurrentFrame();
  const clickProgress =
    clickAtFrame !== undefined
      ? interpolate(frame, [clickAtFrame, clickAtFrame + 16], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 0;

  const isClicking =
    clickAtFrame !== undefined && frame >= clickAtFrame && frame <= clickAtFrame + 6;
  const pressScale = isClicking ? 0.86 : 1;

  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        opacity,
        pointerEvents: 'none',
        zIndex: 45,
        transform: `scale(${pressScale})`,
        transformOrigin: 'top left',
      }}
    >
      {clickProgress > 0 && clickProgress < 1 && (
        <div
          style={{
            position: 'absolute',
            left: -24,
            top: -24,
            width: 48,
            height: 48,
            borderRadius: '50%',
            border: `3px solid ${accentColor}`,
            opacity: 1 - clickProgress,
            transform: `scale(${0.4 + clickProgress * 1.4})`,
          }}
        />
      )}
      <svg
        width="34"
        height="34"
        viewBox="0 0 28 28"
        fill="none"
        style={{ filter: 'drop-shadow(0 6px 12px rgba(0,0,0,0.65))' }}
      >
        <path
          d="M5 3L22.5 14.2L14.4 16.2L10.8 24.5L5 3Z"
          fill="#FFFFFF"
          stroke="#0F172A"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};
