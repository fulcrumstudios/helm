import React from 'react';
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Cursor } from '../components/Cursor';

export const Beat4ColdPoolCoach: React.FC<{ durationFrames: number }> = ({ durationFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const clickFlowFrame = Math.round(durationFrames * 0.16);
  const chatCutFrame = Math.round(durationFrames * 0.36);

  // Cursor moves smoothly to the bright COLD Flow Credits tile (top-right of 2x4 heatmap)
  const moveSpring = spring({ frame: Math.max(0, frame - 4), fps, config: { damping: 16, stiffness: 88 } });
  const cursorX = interpolate(moveSpring, [0, 1], [960, 1665]);
  const cursorY = interpolate(moveSpring, [0, 1], [680, 505]);
  const cursorOpacity = interpolate(
    frame,
    [0, 8, chatCutFrame - 12, chatCutFrame],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // Smooth zoom in on the Coach Chat Q&A once we cut to 06-coach-chat-flow.png
  const chatZoomSpring = spring({
    frame: Math.max(0, frame - chatCutFrame),
    fps,
    config: { damping: 18, stiffness: 65 },
  });

  const inChatPhase = frame >= chatCutFrame;
  const flowSelected = frame >= clickFlowFrame && frame < chatCutFrame;

  const chatScale = inChatPhase ? interpolate(chatZoomSpring, [0, 1], [1.02, 1.2]) : 1.0;
  const chatPanX = inChatPhase ? interpolate(chatZoomSpring, [0, 1], [0, -110]) : 0;
  const chatPanY = inChatPhase ? interpolate(chatZoomSpring, [0, 1], [0, -52]) : 0;

  // Highlight glow around Gemini's #1 Flow launch-video answer in the back half of Beat 4
  const answerGlowStart = Math.round(durationFrames * 0.62);
  const answerGlowOpacity = interpolate(
    frame,
    [answerGlowStart - 8, answerGlowStart + 10],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const activeImage = inChatPhase
    ? 'ui/06-coach-chat-flow.png'
    : flowSelected
      ? 'ui/05-optimizer-flow-selected.png'
      : 'ui/04-optimizer-heatmap.png';

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden', background: '#070B14' }}>
      <div
        style={{
          width: '100%',
          height: '100%',
          position: 'relative',
          transform: `translate(${chatPanX}px, ${chatPanY}px) scale(${chatScale})`,
          transformOrigin: 'center center',
        }}
      >
        <Img
          src={staticFile(activeImage)}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />

        {/* Emerald highlight pulse on the Flow Credits COLD tile right before click */}
        {!inChatPhase && (
          <div
            style={{
              position: 'absolute',
              left: 1495,
              top: 454,
              width: 365,
              height: 112,
              borderRadius: 16,
              border: '3px solid #34D399',
              boxShadow: '0 0 36px rgba(16, 185, 129, 0.55)',
              opacity: interpolate(frame, [10, 22, chatCutFrame - 6, chatCutFrame], [0, 1, 1, 0], {
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp',
              }),
              pointerEvents: 'none',
            }}
          />
        )}

        {/* Crisp amber/emerald highlight around Gemini's #1 Flow Launch Video suggestion */}
        {inChatPhase && answerGlowOpacity > 0.01 && (
          <div
            style={{
              position: 'absolute',
              left: 444,
              top: 563,
              width: 1244,
              height: 70,
              borderRadius: 12,
              background: 'rgba(245, 158, 11, 0.14)',
              border: '2px solid rgba(251, 191, 36, 0.85)',
              boxShadow: '0 0 32px rgba(245, 158, 11, 0.35)',
              opacity: answerGlowOpacity,
              pointerEvents: 'none',
            }}
          />
        )}

        <Cursor x={cursorX} y={cursorY} opacity={cursorOpacity} clickAtFrame={clickFlowFrame} accentColor="#34D399" />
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
          border: '1px solid rgba(251, 191, 36, 0.45)',
          color: '#FBBF24',
          fontSize: 15,
          fontWeight: 700,
          whiteSpace: 'nowrap',
          boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
        }}
      >
        AI Workflow Coach · &ldquo;What can I use these credits for?&rdquo;
      </div>
    </div>
  );
};
