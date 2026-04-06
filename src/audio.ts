import { Project, Voice } from './types';

const voiceBus: Record<Voice, 'low' | 'snare' | 'hats' | 'perc'> = {
  kick: 'low',
  tom: 'low',
  snare: 'snare',
  clapRim: 'snare',
  closedHat: 'hats',
  openHat: 'hats',
  perc: 'perc',
  accent: 'perc'
};

const noiseBuffer = (ctx: BaseAudioContext): AudioBuffer => {
  const b = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
  return b;
};

export class AudioEngine {
  private ctx = new AudioContext();
  private master = this.ctx.createGain();
  private monitor = this.ctx.createGain();
  private busNodes: Record<string, { input: GainNode; gain: GainNode; pan: StereoPannerNode; low: BiquadFilterNode; high: BiquadFilterNode; meter: AnalyserNode }>;
  private noise = noiseBuffer(this.ctx);
  private playhead = 0;
  private nextNoteTime = 0;
  private timer: number | undefined;
  private chainPosition = 0;
  public isPlaying = false;
  public onStep?: (step: number) => void;

  constructor() {
    this.busNodes = Object.fromEntries(['low', 'snare', 'hats', 'perc', 'ext'].map((id) => {
      const input = this.ctx.createGain();
      const low = this.ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 250;
      const high = this.ctx.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 2400;
      const pan = this.ctx.createStereoPanner();
      const gain = this.ctx.createGain();
      const meter = this.ctx.createAnalyser();
      meter.fftSize = 256;
      input.connect(low).connect(high).connect(pan).connect(gain).connect(this.master);
      gain.connect(meter);
      return [id, { input, gain, pan, low, high, meter }];
    })) as AudioEngine['busNodes'];

    this.master.connect(this.monitor).connect(this.ctx.destination);
    this.master.gain.value = 0.85;
    this.monitor.gain.value = 1;
  }

  async ensureStarted(): Promise<void> {
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  setProjectMix(project: Project): void {
    project.mixer.forEach((c) => {
      const bus = this.busNodes[c.id];
      const hasSolo = project.mixer.some((m) => m.solo);
      bus.gain.gain.value = (c.mute || (hasSolo && !c.solo)) ? 0 : c.level;
      bus.pan.pan.value = c.pan;
      bus.low.gain.value = c.tone * 5;
      bus.high.gain.value = c.tone * -5;
    });
    this.master.gain.value = project.masterVolume;
    this.monitor.gain.value = project.settings.monitorLevel;
  }

  getMeters(): Record<string, number> {
    return Object.fromEntries(Object.entries(this.busNodes).map(([id, n]) => {
      const arr = new Float32Array(n.meter.fftSize);
      n.meter.getFloatTimeDomainData(arr);
      let sum = 0;
      for (let i = 0; i < arr.length; i += 1) sum += arr[i] * arr[i];
      return [id, Math.min(1, Math.sqrt(sum / arr.length) * 2.2)];
    }));
  }

  triggerVoice(voice: Voice, velocity: number, time = this.ctx.currentTime): void {
    if (voice === 'accent') return;
    const bus = this.busNodes[voiceBus[voice]].input;
    const amp = velocity;

    if (voice === 'kick' || voice === 'tom') {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      const g = this.ctx.createGain();
      const start = voice === 'kick' ? 130 : 220;
      const end = voice === 'kick' ? 42 : 90;
      o.frequency.setValueAtTime(start, time);
      o.frequency.exponentialRampToValueAtTime(end, time + 0.13);
      g.gain.setValueAtTime(0.0001, time);
      g.gain.exponentialRampToValueAtTime(amp * 0.9, time + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
      o.connect(g).connect(bus);
      o.start(time);
      o.stop(time + 0.18);
      return;
    }

    if (voice === 'snare' || voice === 'clapRim') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = voice === 'snare' ? 1600 : 2100;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(amp * 0.55, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + (voice === 'snare' ? 0.12 : 0.07));
      src.connect(filter).connect(g).connect(bus);
      src.start(time);
      src.stop(time + 0.15);
      return;
    }

    if (voice === 'closedHat' || voice === 'openHat') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 5000;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(amp * 0.33, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + (voice === 'openHat' ? 0.2 : 0.04));
      src.connect(hp).connect(g).connect(bus);
      src.start(time);
      src.stop(time + 0.25);
      return;
    }

    if (voice === 'perc') {
      const o = this.ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = 440;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(amp * 0.25, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
      o.connect(g).connect(bus);
      o.start(time);
      o.stop(time + 0.07);
    }
  }

  play(project: Project): void {
    this.isPlaying = true;
    this.nextNoteTime = this.ctx.currentTime + 0.03;
    this.playhead = 0;
    this.chainPosition = 0;
    this.scheduler(project);
    this.timer = window.setInterval(() => this.scheduler(project), 25);
  }

  stop(): void {
    this.isPlaying = false;
    if (this.timer) window.clearInterval(this.timer);
    this.onStep?.(-1);
  }

  private scheduler(project: Project): void {
    while (this.nextNoteTime < this.ctx.currentTime + 0.12) {
      this.scheduleStep(project, this.playhead, this.nextNoteTime);
      const stepDur = (60 / project.tempo) / 4;
      const swingOffset = this.playhead % 2 === 1 ? project.swing * stepDur * 0.5 : 0;
      this.nextNoteTime += stepDur + swingOffset;
      this.playhead += 1;
      const patternIndex = project.chainMode ? project.chain[this.chainPosition] ?? project.activePattern : project.activePattern;
      const len = project.patterns[patternIndex].length;
      if (this.playhead >= len) {
        this.playhead = 0;
        if (project.chainMode) {
          this.chainPosition = (this.chainPosition + 1) % Math.max(1, project.chain.length);
        }
      }
    }
  }

  private scheduleStep(project: Project, step: number, time: number): void {
    const patternIndex = project.chainMode ? project.chain[this.chainPosition] ?? project.activePattern : project.activePattern;
    const pattern = project.patterns[patternIndex];
    if (pattern.muteSteps[step]) return;
    const variation = pattern.variations[project.variation];
    const accented = variation.steps.accent[step];
    (Object.keys(variation.steps) as Voice[]).forEach((voice) => {
      if (voice === 'accent') return;
      if (variation.steps[voice][step]) this.triggerVoice(voice, accented ? 1 : 0.72, time);
    });
    const delay = Math.max(0, time - this.ctx.currentTime);
    window.setTimeout(() => this.onStep?.(step), delay * 1000);
  }
}
