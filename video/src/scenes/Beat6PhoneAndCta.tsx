import React from 'react';
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

export const Beat6PhoneAndCta: React.FC<{ durationFrames: number }> = ({ durationFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const ctaCutFrame = Math.round(durationFrames * 0.46);

  const phoneEnter = spring({ frame: Math.max(0, frame - 2), fps, config: { damping: 16, stiffness: 90 } });
  const splitOpacity = interpolate(frame, [0, 10, ctaCutFrame - 12, ctaCutFrame + 4], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const ctaSpring = spring({
    frame: Math.max(0, frame - ctaCutFrame),
    fps,
    config: { damping: 16, stiffness: 85 },
  });
  const ctaOpacity = interpolate(frame, [ctaCutFrame - 6, ctaCutFrame + 12], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const floatY = Math.sin(frame * 0.06) * 6;

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        overflow: 'hidden',
        background:
          'radial-gradient(circle at 25% 25%, rgba(59,130,246,0.22), transparent 50%), radial-gradient(circle at 75% 75%, rgba(16,185,129,0.18), transparent 50%), #070B14',
      }}
    >
      {/* Part A: Sleek PC QR + Mobile Phone Frame Split */}
      {splitOpacity > 0.01 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            opacity: splitOpacity,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 84,
            paddingBottom: 60,
          }}
        >
          {/* Left: Clean QR Sync Card */}
          <div
            style={{
              width: 720,
              transform: `translateX(${interpolate(phoneEnter, [0, 1], [-45, 0])}px)`,
              display: 'flex',
              flexDirection: 'column',
              gap: 20,
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignSelf: 'flex-start',
                padding: '7px 16px',
                borderRadius: 999,
                background: 'rgba(59, 130, 246, 0.14)',
                border: '1px solid rgba(96, 165, 250, 0.35)',
                color: '#60A5FA',
                fontSize: 16,
                fontWeight: 700,
              }}
            >
              PC ↔ Phone · Zero Backend
            </div>
            <div style={{ fontSize: 48, fontWeight: 800, color: '#FFFFFF', lineHeight: 1.1, letterSpacing: '-0.025em' }}>
              Carry your live dashboard to your phone.
            </div>
            <div style={{ fontSize: 22, color: '#94A3B8', lineHeight: 1.45 }}>
              Two-way private Google Drive AppData sync — or scan a compressed, secret-free Instant QR code with zero login.
            </div>
            <div
              style={{
                marginTop: 8,
                width: 560,
                height: 360,
                borderRadius: 22,
                overflow: 'hidden',
                border: '1.5px solid rgba(148, 163, 184, 0.24)',
                boxShadow: '0 24px 60px rgba(0, 0, 0, 0.6)',
                position: 'relative',
              }}
            >
              <Img
                src={staticFile('ui/07-phone-sync-qr.png')}
                style={{
                  width: '195%',
                  height: '195%',
                  objectFit: 'cover',
                  objectPosition: '50% 50%',
                  transform: 'translate(-24.5%, -23%)',
                }}
              />
            </div>
          </div>

          {/* Right: Sleek Phone Frame displaying real 390x844 mobile PoolDeck */}
          <div
            style={{
              transform: `translateY(${interpolate(phoneEnter, [0, 1], [55, 0]) + floatY}px)`,
              width: 344,
              height: 730,
              borderRadius: 48,
              padding: 12,
              background: 'linear-gradient(145deg, #334155, #0F172A)',
              boxShadow: '0 40px 90px rgba(0,0,0,0.75), 0 0 60px rgba(59,130,246,0.2)',
              border: '1.5px solid rgba(148,163,184,0.35)',
            }}
          >
            <div
              style={{
                width: '100%',
                height: '100%',
                borderRadius: 38,
                overflow: 'hidden',
                background: '#070B14',
              }}
            >
              <Img
                src={staticFile('ui/08-mobile-deck.png')}
                style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top' }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Part B: Clean Apple-Minimal End Card CTA */}
      {ctaOpacity > 0.01 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            opacity: ctaOpacity,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            paddingBottom: 60,
            transform: `scale(${interpolate(ctaSpring, [0, 1], [0.94, 1])})`,
          }}
        >
          {/* Glowing PD Logo */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 22, marginBottom: 26 }}>
            <div
              style={{
                width: 82,
                height: 82,
                borderRadius: 22,
                padding: 3.5,
                background: 'linear-gradient(135deg, #3B82F6 0%, #34D399 52%, #F59E0B 100%)',
                boxShadow: '0 0 48px rgba(59, 130, 246, 0.35)',
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  borderRadius: 19,
                  background: '#070B14',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FFFFFF',
                  fontSize: 30,
                  fontWeight: 800,
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                PD
              </div>
            </div>
            <div style={{ fontSize: 72, fontWeight: 800, color: '#FFFFFF', letterSpacing: '-0.03em' }}>
              PoolDeck
            </div>
          </div>

          <div
            style={{
              fontSize: 36,
              fontWeight: 600,
              color: '#CBD5E1',
              marginBottom: 38,
              letterSpacing: '-0.015em',
            }}
          >
            Your entire Google AI plan, in one calm view.
          </div>

          {/* URL Pill */}
          <div
            style={{
              padding: '18px 38px',
              borderRadius: 999,
              background: 'linear-gradient(90deg, rgba(37, 99, 235, 0.24), rgba(16, 185, 129, 0.22))',
              border: '1.5px solid rgba(96, 165, 250, 0.55)',
              boxShadow: '0 18px 50px rgba(37, 99, 235, 0.28)',
              color: '#FFFFFF',
              fontSize: 30,
              fontWeight: 700,
              fontFamily: "'JetBrains Mono', monospace",
              marginBottom: 30,
            }}
          >
            pooldeck.fulcrumstudios.dev
          </div>

          {/* Trust Pills */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, color: '#94A3B8', fontSize: 20, fontWeight: 600 }}>
            <span style={{ color: '#34D399' }}>● 100% Client-Side</span>
            <span>·</span>
            <span>Zero Tracking</span>
            <span>·</span>
            <span>Free &amp; MIT Open Source</span>
          </div>
        </div>
      )}
    </div>
  );
};
