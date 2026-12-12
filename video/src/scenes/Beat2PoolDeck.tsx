import React from 'react';
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

interface HighlightBox {
  label: string;
  sub: string;
  color: string;
  // Coordinates in 1920x1080 space matching 01-pool-deck.png
  left: number;
  top: number;
  width: number;
  height: number;
  startRatio: number;
  endRatio: number;
}

const HIGHLIGHTS: HighlightBox[] = [
  {
    label: 'Antigravity · Gemini Models',
    sub: 'Live Verified (agy CLI) · 78% 5h left',
    color: '#34D399',
    left: 882,
    top: 433,
    width: 492,
    height: 300,
    startRatio: 0.14,
    endRatio: 0.39,
  },
  {
    label: 'Separate Claude & GPT Pool',
    sub: '100% open while Gemini works',
    color: '#A78BFA',
    left: 1396,
    top: 433,
    width: 492,
    height: 300,
    startRatio: 0.37,
    endRatio: 0.61,
  },
  {
    label: 'Cloud / AI Studio Credits',
    sub: '1-Click Claim · +$100 Unclaimed Monthly Credits',
    color: '#10B981',
    left: 882,
    top: 755,
    width: 492,
    height: 295,
    startRatio: 0.59,
    endRatio: 0.96,
  },
];

export const Beat2PoolDeck: React.FC<{ durationFrames: number }> = ({ durationFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const scale = interpolate(frame, [0, durationFrames], [1.0, 1.07], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const panX = interpolate(frame, [0, durationFrames * 0.5, durationFrames], [0, -24, -6], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const panY = interpolate(frame, [0, durationFrames * 0.55, durationFrames], [0, -14, -84], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const badgeSpring = spring({ frame: Math.max(0, frame - 10), fps, config: { damping: 16 } });

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden', background: '#070B14' }}>
      <div
        style={{
          width: '100%',
          height: '100%',
          position: 'relative',
          transform: `translate(${panX}px, ${panY}px) scale(${scale})`,
          transformOrigin: 'center center',
        }}
      >
        <Img
          src={staticFile('ui/01-pool-deck.png')}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />

        {/* Sequential calm spotlight outlines on the 3 hero pools */}
        {HIGHLIGHTS.map((h) => {
          const sFrame = Math.round(h.startRatio * durationFrames);
          const eFrame = Math.round(h.endRatio * durationFrames);
          const opacity = interpolate(
            frame,
            [sFrame - 8, sFrame + 6, eFrame - 8, eFrame + 6],
            [0, 1, 1, 0],
            { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
          );
          if (opacity <= 0.01) return null;
          return (
            <div
              key={h.label}
              style={{
                position: 'absolute',
                left: h.left,
                top: h.top,
                width: h.width,
                height: h.height,
                borderRadius: 24,
                border: `3px solid ${h.color}`,
                boxShadow: `0 0 36px ${h.color}66, inset 0 0 24px ${h.color}22`,
                opacity,
                pointerEvents: 'none',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: -46,
                  left: 14,
                  padding: '6px 14px',
                  borderRadius: 12,
                  background: '#090E1A',
                  border: `1.5px solid ${h.color}`,
                  color: '#F8FAFC',
                  fontSize: 17,
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.55)',
                }}
              >
                <span style={{ color: h.color, marginRight: 8 }}>●</span>
                {h.sub}
              </div>
            </div>
          );
        })}
      </div>

      {/* Top subtle floating tag */}
      <div
        style={{
          position: 'absolute',
          top: 24,
          left: '50%',
          transform: `translateX(-50%) translateY(${interpolate(badgeSpring, [0, 1], [-18, 0])}px)`,
          opacity: badgeSpring,
          padding: '8px 18px',
          borderRadius: 999,
          background: 'rgba(9, 14, 26, 0.86)',
          border: '1px solid rgba(96, 165, 250, 0.35)',
          color: '#E2E8F0',
          fontSize: 16,
          fontWeight: 700,
          letterSpacing: '0.02em',
          boxShadow: '0 10px 28px rgba(0,0,0,0.45)',
        }}
      >
        <span style={{ color: '#34D399' }}>●</span> PoolDeck · Free, Local &amp; Real-Time
      </div>
    </div>
  );
};
