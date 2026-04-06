import { MixerChannel, Pattern, PatternVariation, Project, VOICES } from './types';

const makeVariation = (): PatternVariation => ({
  steps: Object.fromEntries(VOICES.map((v) => [v, Array.from({ length: 16 }, () => false)])) as PatternVariation['steps']
});

export const makePattern = (name: string): Pattern => ({
  name,
  length: 16,
  muteSteps: Array.from({ length: 16 }, () => false),
  variations: {
    A: makeVariation(),
    B: makeVariation()
  }
});

const defaultMixer = (): MixerChannel[] => [
  { id: 'low', name: 'Low Drums', level: 0.85, pan: 0, tone: 0, mute: false, solo: false, meter: 0 },
  { id: 'snare', name: 'Snare/Clap', level: 0.85, pan: 0, tone: 0, mute: false, solo: false, meter: 0 },
  { id: 'hats', name: 'Hi-Hats', level: 0.78, pan: 0, tone: 0.1, mute: false, solo: false, meter: 0 },
  { id: 'perc', name: 'Perc Bus', level: 0.74, pan: 0, tone: 0, mute: false, solo: false, meter: 0 },
  { id: 'ext', name: 'External In', level: 0.7, pan: 0, tone: 0, mute: false, solo: false, meter: 0 }
];

export const createDefaultProject = (name = 'Untitled Program'): Project => ({
  id: crypto.randomUUID(),
  name,
  tempo: 112,
  swing: 0,
  activePattern: 0,
  variation: 'A',
  isWriteEnabled: false,
  chainMode: false,
  chain: [0],
  patterns: Array.from({ length: 16 }, (_, i) => makePattern(`P${String(i + 1).padStart(2, '0')}`)),
  mixer: defaultMixer(),
  masterVolume: 0.88,
  settings: { monitorLevel: 0.9 },
  updatedAt: Date.now()
});

export const deepCloneProject = (project: Project): Project => structuredClone(project);
