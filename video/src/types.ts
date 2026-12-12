export interface CaptionCue {
  atRatio: number;
  text: string;
}

export interface BeatTiming {
  id: string;
  title: string;
  startFrame: number;
  durationFrames: number;
  audioStartFrame: number;
  audioFrames: number;
  audioSec: number;
  audioFile: string | null;
  captions: CaptionCue[];
}

export interface TimingConfig {
  fps: number;
  width: number;
  height: number;
  voice: string;
  hasMusic: boolean;
  musicFile: string | null;
  hasMetaVideo: boolean;
  metaVideoFile: string | null;
  metaVideoDurationSec: number;
  totalFrames: number;
  totalSeconds: number;
  beats: BeatTiming[];
}
