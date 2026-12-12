import React from 'react';
import { Composition } from 'remotion';
import { PoolDeckExplainer } from './PoolDeckExplainer';
import timingData from './timing.json';
import type { TimingConfig } from './types';

const timing = timingData as TimingConfig;

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="PoolDeckExplainer"
      component={PoolDeckExplainer}
      durationInFrames={timing.totalFrames}
      fps={timing.fps}
      width={timing.width}
      height={timing.height}
      defaultProps={{ timing }}
    />
  );
};
