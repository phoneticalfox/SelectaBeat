import { LibraryBank, Voice } from './types';

const pattern = (name: string, tempo: number, swing: number, steps: Partial<Record<Voice, number[]>>) => ({
  name,
  length: 16,
  muteSteps: Array(16).fill(false),
  variations: {
    A: {
      steps: {
        kick: fill(steps.kick),
        snare: fill(steps.snare),
        closedHat: fill(steps.closedHat),
        openHat: fill(steps.openHat),
        tom: fill(steps.tom),
        clapRim: fill(steps.clapRim),
        perc: fill(steps.perc),
        accent: fill(steps.accent)
      }
    },
    B: {
      steps: {
        kick: fill(steps.kick),
        snare: fill(steps.snare),
        closedHat: fill(steps.closedHat),
        openHat: fill(steps.openHat),
        tom: fill(steps.tom),
        clapRim: fill(steps.clapRim),
        perc: fill(steps.perc),
        accent: fill(steps.accent)
      }
    }
  },
  tempo,
  swing
});

const fill = (hits: number[] = []) => Array.from({ length: 16 }, (_, i) => hits.includes(i));

export const LIBRARIES: LibraryBank[] = [
  {
    id: 'rock',
    name: 'Rock',
    presets: [
      { id: 'rock-power', name: 'Power 8 Beat', tempo: 124, swing: 0.04, patterns: [pattern('Power 8',124,0.04,{kick:[0,4,8,11],snare:[4,12],closedHat:[0,2,4,6,8,10,12,14],accent:[0,4,8,12],clapRim:[12]})], chain:[0] }
    ]
  },
  {
    id: 'disco',
    name: 'Disco',
    presets: [
      { id: 'disco-floor', name: 'Four On Floor', tempo: 118, swing: 0.08, patterns: [pattern('Disco Floor',118,0.08,{kick:[0,4,8,12],snare:[4,12],closedHat:[0,2,4,6,8,10,12,14],openHat:[3,7,11,15],perc:[2,6,10,14],accent:[0,4,8,12]})], chain:[0] }
    ]
  },
  {
    id: 'latin',
    name: 'Latin',
    presets: [
      { id: 'latin-clave', name: 'Clave Drive', tempo: 106, swing: 0.12, patterns: [pattern('Clave',106,0.12,{kick:[0,6,8,14],snare:[4,12],closedHat:[0,2,4,6,8,10,12,14],perc:[0,3,7,10,12,15],tom:[5,13],accent:[0,3,10]})], chain:[0] }
    ]
  },
  {
    id: 'march',
    name: 'March',
    presets: [
      { id: 'march-band', name: 'Band March', tempo: 96, swing: 0, patterns: [pattern('March',96,0,{kick:[0,4,8,12],snare:[2,6,10,14],closedHat:[0,2,4,6,8,10,12,14],tom:[3,11],accent:[0,8]})], chain:[0] }
    ]
  },
  {
    id: 'educational',
    name: 'Educational',
    presets: [
      { id: 'edu-basic', name: 'Basic Counting', tempo: 100, swing: 0, patterns: [pattern('Count 1-2-3-4',100,0,{kick:[0,8],snare:[4,12],closedHat:[0,4,8,12],accent:[0,4,8,12]})], chain:[0] }
    ]
  },
  {
    id: 'commercial',
    name: 'Commercial Cues',
    presets: [
      { id: 'cue-upbeat', name: 'Upbeat Sting', tempo: 128, swing: 0.05, patterns: [pattern('Cue A',128,0.05,{kick:[0,4,6,8,12],snare:[4,12],closedHat:[0,2,4,6,8,10,12,14],clapRim:[7,15],accent:[0,6,12]})], chain:[0] }
    ]
  }
];
