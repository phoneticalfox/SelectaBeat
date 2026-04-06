import { Project, Voice } from './types';

const voiceOrder: Voice[] = ['kick', 'snare', 'closedHat', 'openHat', 'tom', 'clapRim', 'perc'];

const busOf = (v: Voice): 'low'|'snare'|'hats'|'perc' => ({ kick:'low', tom:'low', snare:'snare', clapRim:'snare', closedHat:'hats', openHat:'hats', perc:'perc', accent:'perc' }[v] as 'low'|'snare'|'hats'|'perc');

const createNoise = (ctx: OfflineAudioContext): AudioBuffer => {
  const b = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
  return b;
};

const trigger = (ctx: OfflineAudioContext, noise: AudioBuffer, voice: Voice, velocity: number, bus: GainNode, time: number): void => {
  if (voice === 'kick' || voice === 'tom') {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(voice === 'kick' ? 130 : 220, time);
    o.frequency.exponentialRampToValueAtTime(voice === 'kick' ? 42 : 90, time + 0.13);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(velocity * 0.9, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
    o.connect(g).connect(bus); o.start(time); o.stop(time + 0.18); return;
  }
  if (voice === 'snare' || voice === 'clapRim' || voice === 'closedHat' || voice === 'openHat') {
    const src = ctx.createBufferSource(); src.buffer = noise;
    const f = ctx.createBiquadFilter();
    if (voice === 'snare' || voice === 'clapRim') { f.type = 'bandpass'; f.frequency.value = voice === 'snare' ? 1600 : 2100; }
    else { f.type = 'highpass'; f.frequency.value = 5000; }
    const g = ctx.createGain();
    g.gain.setValueAtTime(velocity * (voice === 'snare' ? 0.55 : voice === 'clapRim' ? 0.48 : 0.33), time);
    const rel = voice === 'snare' ? 0.12 : voice === 'clapRim' ? 0.07 : voice === 'openHat' ? 0.2 : 0.04;
    g.gain.exponentialRampToValueAtTime(0.0001, time + rel);
    src.connect(f).connect(g).connect(bus); src.start(time); src.stop(time + rel + 0.04); return;
  }
  if (voice === 'perc') {
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 440;
    const g = ctx.createGain(); g.gain.setValueAtTime(velocity * 0.25, time); g.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
    o.connect(g).connect(bus); o.start(time); o.stop(time + 0.07);
  }
};

export const renderProjectWav = async (project: Project): Promise<Blob> => {
  const bars = Math.max(1, project.chain.length);
  const seconds = ((60 / project.tempo) / 4) * 16 * bars + 1;
  const ctx = new OfflineAudioContext(2, Math.ceil(44100 * seconds), 44100);
  const master = ctx.createGain();
  master.gain.value = project.masterVolume * project.settings.monitorLevel;
  master.connect(ctx.destination);

  const buses = Object.fromEntries(['low','snare','hats','perc'].map((id) => { const g = ctx.createGain(); g.connect(master); return [id,g]; })) as Record<string, GainNode>;
  project.mixer.forEach((ch) => {
    if (buses[ch.id]) buses[ch.id].gain.value = ch.mute ? 0 : ch.level;
  });

  const noise = createNoise(ctx);
  let t = 0.05;
  const stepDur = (60 / project.tempo) / 4;
  for (let p = 0; p < bars; p += 1) {
    const pIdx = project.chain[p] ?? project.activePattern;
    const pat = project.patterns[pIdx];
    for (let s = 0; s < pat.length; s += 1) {
      if (!pat.muteSteps[s]) {
        const steps = pat.variations[project.variation].steps;
        const accent = steps.accent[s];
        voiceOrder.forEach((v) => {
          if (steps[v][s]) trigger(ctx, noise, v, accent ? 1 : 0.72, buses[busOf(v)], t + (s % 2 ? project.swing * stepDur * 0.5 : 0));
        });
      }
      t += stepDur;
    }
  }

  const rendered = await ctx.startRendering();
  const wav = encodeWAV(rendered);
  return new Blob([wav], { type: 'audio/wav' });
};

const encodeWAV = (buffer: AudioBuffer): ArrayBuffer => {
  const channels = [buffer.getChannelData(0), buffer.getChannelData(1)];
  const length = channels[0].length * 4;
  const view = new DataView(new ArrayBuffer(44 + length));
  writeString(view, 0, 'RIFF'); view.setUint32(4, 36 + length, true); writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
  view.setUint32(24, buffer.sampleRate, true); view.setUint32(28, buffer.sampleRate * 4, true); view.setUint16(32, 4, true); view.setUint16(34, 16, true);
  writeString(view, 36, 'data'); view.setUint32(40, length, true);
  let off = 44;
  for (let i = 0; i < channels[0].length; i += 1) {
    for (let c = 0; c < 2; c += 1) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true); off += 2;
    }
  }
  return view.buffer;
};

const writeString = (view: DataView, offset: number, txt: string): void => {
  for (let i = 0; i < txt.length; i += 1) view.setUint8(offset + i, txt.charCodeAt(i));
};
