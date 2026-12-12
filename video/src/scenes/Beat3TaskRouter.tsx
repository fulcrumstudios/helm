import React from 'react';
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Cursor } from '../components/Cursor';

const QUERY_TEXT = 'generate game icons';

export const Beat3TaskRouter: React.FC<{ durationFrames: number }> = ({ durationFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const clickFrame = 32;
  const typeStart = 38;
  const typeEnd = 82;
  const resultRevealFrame = 86;

  // Cursor moves smoothly to the search input bar (x ~ 660, y ~ 138 in 1920x1080)
  const cursorMove = spring({ frame: Math.max(0, frame - 6), fps, config: { damping: 16, stiffness: 85 } });
  const cursorX = interpolate(cursorMove, [0, 1], [1160, 620]);
  const cursorY = interpolate(cursorMove, [0, 1], [520, 136]);
  const cursorOpacity = interpolate(frame, [0, 8, typeEnd + 10, typeEnd + 24], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const typedChars = Math.floor(
    interpolate(frame, [typeStart, typeEnd], [0, QUERY_TEXT.length], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    })
  );
  const typedSlice = QUERY_TEXT.slice(0, typedChars);

  const revealSpring = spring({
    frame: Math.max(0, frame - resultRevealFrame),
    fps,
    config: { damping: 15, stiffness: 95 },
  });

  // Smooth zoom push toward the emerald "Best Pool Right Now" card while keeping full card edges unclipped
  const zoomScale = interpolate(revealSpring, [0, 1], [1.0, 1.16]);
  const panX = interpolate(revealSpring, [0, 1], [0, -78]);
  const panY = interpolate(revealSpring, [0, 1], [0, 108]);

  const showResultImage = frame >= resultRevealFrame;

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden', background: '#070B14' }}>
      <div
        style={{
          width: '100%',
          height: '100%',
          position: 'relative',
          transform: `translate(${panX}px, ${panY}px) scale(${zoomScale})`,
          transformOrigin: 'center center',
        }}
      >
        <Img
          src={staticFile(showResultImage ? 'ui/03-task-router-icons.png' : 'ui/02-task-router-empty.png')}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />

        {/* Animated typing overlay inside search input before result image swaps in */}
        {!showResultImage && frame >= clickFrame && (
          <div
            style={{
              position: 'absolute',
              left: 382,
              top: 112,
              width: 910,
              height: 46,
              borderRadius: 14,
              background: '#111827',
              border: '2px solid #3B82F6',
              boxShadow: '0 0 24px rgba(59,130,246,0.35)',
              display: 'flex',
              alignItems: 'center',
              paddingLeft: 44,
              color: '#F8FAFC',
              fontSize: 18,
              fontWeight: 500,
            }}
          >
            <span>{typedSlice}</span>
            <span
              style={{
                display: 'inline-block',
                width: 2,
                height: 22,
                background: '#60A5FA',
                marginLeft: 2,
                opacity: frame % 16 < 10 ? 1 : 0,
              }}
            />
          </div>
        )}

        {/* Glowing emerald accent frame around Best Pool Right Now once revealed */}
        {showResultImage && (
          <div
            style={{
              position: 'absolute',
              left: 363,
              top: 188,
              width: 1524,
              height: 204,
              borderRadius: 22,
              border: '2.5px solid rgba(52, 211, 153, 0.85)',
              boxShadow: '0 0 42px rgba(16, 185, 129, 0.35)',
              opacity: interpolate(revealSpring, [0, 0.5, 1], [0, 1, 0.9]),
              pointerEvents: 'none',
            }}
          />
        )}

        <Cursor x={cursorX} y={cursorY} opacity={cursorOpacity} clickAtFrame={clickFrame} accentColor="#3B82F6" />
      </div>

      {/* Centered top pill nestled in the empty header gap */}
      <div
        style={{
          position: 'absolute',
          top: 16,
          left: '50%',
          transform: 'translateX(-50%)',
          padding: '8px 18px',
          borderRadius: 999,
          background: 'rgba(9, 14, 26, 0.88)',
          border: '1px solid rgba(52, 211, 153, 0.45)',
          color: '#34D399',
          fontSize: 15,
          fontWeight: 700,
          whiteSpace: 'nowrap',
          boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
        }}
      >
        Live Task Router · &ldquo;Which pool right now?&rdquo;
      </div>
    </div>
  );
};
