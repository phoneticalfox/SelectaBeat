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
  private pendingStepEvents = new Set<number>();

  private auditionTimer: number | undefined;
  private auditionStopTimer: number | undefined;
  private auditionPlayhead = 0;
  private auditionChainPosition = 0;
  private auditionNextNoteTime = 0;
  private auditionToken = 0;

  private extBuffer: AudioBuffer | null = null;
  private extSource: AudioBufferSourceNode | null = null;
  private extStartedAt = 0;
  private extOffset = 0;

  public isPlaying = false;
  public isAuditioning = false;
  public isExternalPlaying = false;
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

  async loadExternalBuffer(file: File): Promise<void> {
    const data = await file.arrayBuffer();
    this.extBuffer = await this.ctx.decodeAudioData(data.slice(0));
    this.stopExternalAudio();
    this.extOffset = 0;
  }

  getExternalDuration(): number {
    return this.extBuffer?.duration ?? 0;
  }

  playExternalAudio(): void {
    if (!this.extBuffer) return;
    this.stopExternalAudio();
    const src = this.ctx.createBufferSource();
    src.buffer = this.extBuffer;
    src.connect(this.busNodes.ext.input);
    this.extSource = src;
    this.extStartedAt = this.ctx.currentTime;
    src.start(0, this.extOffset);
    this.isExternalPlaying = true;
    src.onended = () => {
      if (this.extSource === src) {
        this.extSource = null;
        this.extOffset = 0;
        this.isExternalPlaying = false;
      }
    };
  }

  stopExternalAudio(): void {
    if (this.extSource) {
      this.extSource.onended = null;
      this.extOffset += this.ctx.currentTime - this.extStartedAt;
      this.extSource.stop();
      this.extSource.disconnect();
      this.extSource = null;
    }
    this.isExternalPlaying = false;
  }

  resetExternalAudio(): void {
    this.stopExternalAudio();
    this.extOffset = 0;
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
    this.stopAudition();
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
    this.timer = undefined;
    this.clearPendingStepEvents();
    this.onStep?.(-1);
  }

  startAudition(project: Project, stopAfterSeconds: number): void {
    this.stop();
    this.stopAudition();
    this.isAuditioning = true;
    this.auditionToken += 1;
    const token = this.auditionToken;
    this.auditionPlayhead = 0;
    this.auditionChainPosition = 0;
    this.auditionNextNoteTime = this.ctx.currentTime + 0.03;
    this.scheduler(project, false, true, token);
    this.auditionTimer = window.setInterval(() => this.scheduler(project, false, true, token), 25);
    this.auditionStopTimer = window.setTimeout(() => {
      if (token !== this.auditionToken) return;
      this.stopAudition();
    }, stopAfterSeconds * 1000 + 120);
  }

  stopAudition(): void {
    this.isAuditioning = false;
    this.auditionToken += 1;
    if (this.auditionTimer) window.clearInterval(this.auditionTimer);
    this.auditionTimer = undefined;
    if (this.auditionStopTimer) window.clearTimeout(this.auditionStopTimer);
    this.auditionStopTimer = undefined;
  }

  private scheduler(project: Project, emitStep = true, isAudition = false, token?: number): void {
    const lookAhead = this.ctx.currentTime + 0.12;
    while ((isAudition ? this.auditionNextNoteTime : this.nextNoteTime) < lookAhead) {
      if (isAudition && token !== this.auditionToken) return;
      const step = isAudition ? this.auditionPlayhead : this.playhead;
      const noteTime = isAudition ? this.auditionNextNoteTime : this.nextNoteTime;
      const chainPosition = isAudition ? this.auditionChainPosition : this.chainPosition;
      this.scheduleStep(project, step, chainPosition, noteTime, emitStep);

      const stepDur = (60 / project.tempo) / 4;
      const swingOffset = step % 2 === 1 ? project.swing * stepDur * 0.5 : 0;
      if (isAudition) {
        this.auditionNextNoteTime += stepDur + swingOffset;
        this.auditionPlayhead += 1;
      } else {
        this.nextNoteTime += stepDur + swingOffset;
        this.playhead += 1;
      }

      const patternIndex = project.chainMode ? project.chain[chainPosition] ?? project.activePattern : project.activePattern;
      const len = project.patterns[patternIndex].length;
      const updatedStep = isAudition ? this.auditionPlayhead : this.playhead;
      if (updatedStep >= len) {
        if (isAudition) this.auditionPlayhead = 0;
        else this.playhead = 0;
        if (project.chainMode) {
          if (isAudition) this.auditionChainPosition = (this.auditionChainPosition + 1) % Math.max(1, project.chain.length);
          else this.chainPosition = (this.chainPosition + 1) % Math.max(1, project.chain.length);
        }
      }
    }
  }

  private scheduleStep(project: Project, step: number, chainPosition: number, time: number, emitStep: boolean): void {
    const patternIndex = project.chainMode ? project.chain[chainPosition] ?? project.activePattern : project.activePattern;
    const pattern = project.patterns[patternIndex];
    if (pattern.muteSteps[step]) return;
    const variation = pattern.variations[project.variation];
    const accented = variation.steps.accent[step];
    (Object.keys(variation.steps) as Voice[]).forEach((voice) => {
      if (voice === 'accent') return;
      if (variation.steps[voice][step]) this.triggerVoice(voice, accented ? 1 : 0.72, time);
    });

    if (emitStep) {
      const delay = Math.max(0, time - this.ctx.currentTime);
      const timeout = window.setTimeout(() => {
        this.pendingStepEvents.delete(timeout);
        this.onStep?.(step);
      }, delay * 1000);
      this.pendingStepEvents.add(timeout);
    }
  }

  private clearPendingStepEvents(): void {
    this.pendingStepEvents.forEach((id) => window.clearTimeout(id));
    this.pendingStepEvents.clear();
  }
}
