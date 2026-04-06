export const VOICES = ['kick', 'snare', 'closedHat', 'openHat', 'tom', 'clapRim', 'perc', 'accent'] as const;
export type Voice = (typeof VOICES)[number];
export const VOICE_LABELS: Record<Voice, string> = {
  kick: 'Kick',
  snare: 'Snare',
  closedHat: 'Closed Hat',
  openHat: 'Open Hat',
  tom: 'Tom',
  clapRim: 'Clap / Rim',
  perc: 'Perc',
  accent: 'Accent'
};

export type Variation = 'A' | 'B';

export interface PatternVariation {
  steps: Record<Voice, boolean[]>;
}

export interface Pattern {
  name: string;
  length: number;
  muteSteps: boolean[];
  variations: Record<Variation, PatternVariation>;
}

export interface MixerChannel {
  id: 'low' | 'snare' | 'hats' | 'perc' | 'ext';
  name: string;
  level: number;
  pan: number;
  tone: number;
  mute: boolean;
  solo: boolean;
  meter: number;
}

export interface AppSettings {
  monitorLevel: number;
}

export interface Project {
  id: string;
  name: string;
  tempo: number;
  swing: number;
  activePattern: number;
  variation: Variation;
  isWriteEnabled: boolean;
  chainMode: boolean;
  chain: number[];
  patterns: Pattern[];
  mixer: MixerChannel[];
  masterVolume: number;
  settings: AppSettings;
  updatedAt: number;
}

export interface LibraryPreset {
  id: string;
  name: string;
  tempo: number;
  swing: number;
  patterns: Partial<Pattern>[];
  chain: number[];
}

export interface LibraryBank {
  id: string;
  name: string;
  presets: LibraryPreset[];
}
