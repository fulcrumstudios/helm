import React from 'react';
import { Audio, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CaptionBar } from './components/CaptionBar';
import { Beat1Hook } from './scenes/Beat1Hook';
import { Beat2PoolDeck } from './scenes/Beat2PoolDeck';
import { Beat3TaskRouter } from './scenes/Beat3TaskRouter';
import { Beat4ColdPoolCoach } from './scenes/Beat4ColdPoolCoach';
import { Beat5MetaFlowReveal } from './scenes/Beat5MetaFlowReveal';
import { Beat6PhoneAndCta } from './scenes/Beat6PhoneAndCta';
import type { TimingConfig } from './types';

export const PoolDeckExplainer: React.FC<{ timing: TimingConfig }> = ({ timing }) => {
  const frame = useCurrentFrame();

  // Compute gentle background music envelope: duck softly under narration, swell gracefully on Beat 5 visual savor & outro
  const beat5 = timing.beats.find((b) => b.id === 'beat-5');
  const musicVolume = (f: number) => {
    const fadeIn = interpolate(f, [0, 30], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const fadeOut = interpolate(f, [timing.totalFrames - 45, timing.totalFrames], [1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    let baseVol = 0.13;
    if (beat5) {
      const swellStart = beat5.startFrame + beat5.audioStartFrame + beat5.audioFrames - 6;
      const swellEnd = beat5.startFrame + beat5.durationFrames;
      if (f >= swellStart && f <= swellEnd) {
        baseVol = interpolate(f, [swellStart, swellStart + 18, swellEnd - 15, swellEnd], [0.13, 0.3, 0.3, 0.14], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
      }
    }
    return baseVol * fadeIn * fadeOut;
  };

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: '#070B14',
        fontFamily: "'Plus Jakarta Sans', 'Segoe UI', system-ui, -apple-system, sans-serif",
        position: 'relative',
      }}
    >
      {/* Subtle Background Instrumental Track */}
      {timing.hasMusic && timing.musicFile && (
        <Audio src={staticFile(timing.musicFile)} volume={musicVolume} loop />
      )}

      {/* 6 Sequenced Story Beats */}
      {timing.beats.map((beat) => (
        <Sequence key={beat.id} from={beat.startFrame} durationInFrames={beat.durationFrames}>
          {beat.id === 'beat-1' && <Beat1Hook durationFrames={beat.durationFrames} />}
          {beat.id === 'beat-2' && <Beat2PoolDeck durationFrames={beat.durationFrames} />}
          {beat.id === 'beat-3' && <Beat3TaskRouter durationFrames={beat.durationFrames} />}
          {beat.id === 'beat-4' && <Beat4ColdPoolCoach durationFrames={beat.durationFrames} />}
          {beat.id === 'beat-5' && (
            <Beat5MetaFlowReveal
              durationFrames={beat.durationFrames}
              hasMetaVideo={timing.hasMetaVideo}
              metaVideoFile={timing.metaVideoFile}
            />
          )}
          {beat.id === 'beat-6' && <Beat6PhoneAndCta durationFrames={beat.durationFrames} />}

          {/* Per-Beat Narrator Audio synced cleanly inside its Sequence */}
          {beat.audioFile && (
            <Sequence from={beat.audioStartFrame}>
              <Audio src={staticFile(beat.audioFile)} volume={1} />
            </Sequence>
          )}

          {/* Crisp Frosted-Glass Captions */}
          <CaptionBar
            captions={beat.captions}
            audioStartFrame={beat.audioStartFrame}
            audioFrames={beat.audioFrames}
          />
        </Sequence>
      ))}

      {/* Subtle 2px Progress Bar at Very Top Edge */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          height: 3,
          width: `${Math.min(100, (frame / Math.max(1, timing.totalFrames)) * 100)}%`,
          background: 'linear-gradient(90deg, #3B82F6, #34D399, #F59E0B)',
          opacity: 0.75,
          zIndex: 60,
        }}
      />
    </div>
  );
};
