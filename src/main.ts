import './styles.css';
import { AudioEngine } from './audio';
import { renderProjectWav } from './exporter';
import { LIBRARIES } from './libraries';
import { createDefaultProject, deepCloneProject } from './state';
import { deleteProject, getProject, listProjects, saveProject } from './storage';
import { Project, VOICE_LABELS, Voice } from './types';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('App element missing');

let project: Project = createDefaultProject('Studio Program 1');
let playheadStep = -1;
let lastBounce: Blob | null = null;
let lastBounceUrl: string | null = null;
let lastBouncePlaybackUrl: string | null = null;
let lastBounceAudio: HTMLAudioElement | null = null;
let lastProjectExportUrl: string | null = null;
let meterFillEls = new Map<string, HTMLDivElement>();
const audio = new AudioEngine();

audio.onStep = (s) => {
  playheadStep = s;
  renderStepGrid();
};

const template = `
<div class="console">
  <header><h1>RCA SelectaBeat</h1><span>Hybrid Rhythm Workstation / Arrangement Console</span><button id="helpBtn">Help</button></header>
  <div class="zones">
    <section><h2>1. INPUT MIXER</h2><div id="mixer"></div>
      <div class="controls extControls"><label>External In File <input id="extAudioFile" type="file" accept="audio/*"></label>
      <button id="extPlay">Play Ext</button><button id="extStop">Stop Ext</button><button id="extReset">Rewind Ext</button><span id="extStatus">No file loaded</span></div>
    </section>
    <section><h2>2. RHYTHM PROGRAMMER</h2>
      <div class="controls"><label>Tempo <input id="tempo" type="range" min="60" max="180" /></label><span id="tempoV"></span>
      <label>Swing <input id="swing" type="range" min="0" max="0.35" step="0.01"/></label><span id="swingV"></span>
      <label>Pattern <select id="patternSel"></select></label>
      <label>Length <input id="length" type="range" min="4" max="16" step="1"/></label><span id="lenV"></span>
      <button id="clearPattern">Clear</button><button id="copyPattern">Copy</button>
      <button id="varA">Var A</button><button id="varB">Var B</button></div>
      <div id="stepGrid"></div>
    </section>
    <section><h2>3. SONG MEMORY (PROGRAM Cassette)</h2>
      <div class="controls"><input id="projectName" aria-label="Project name"/><button id="saveProject">Save</button><button id="newProject">New</button><button id="exportProject">Export JSON</button><input type="file" id="importProject" accept="application/json"/></div>
      <div id="projects"></div>
      <div class="controls"><label>Pattern Chain (comma separated 1-16)<input id="chainInput"/></label><button id="applyChain">Apply Chain</button><label><input id="chainMode" type="checkbox"/> Chain Mode</label></div>
    </section>
    <section><h2>4. SYNC DECK (Reel / Bounce)</h2>
      <div class="controls"><button id="bounceBtn">Bounce Song to WAV</button><button id="playBounce">Play Last Bounce</button><a id="downloadBounce" download="selectabeat-bounce.wav">Download</a></div>
      <div id="syncLamp" class="lamp">SYNC PULSE</div>
    </section>
    <section><h2>5. MASTER CONTROL</h2>
      <div class="transport">
        <button id="playBtn">Play [Space]</button><button id="stopBtn">Stop [S]</button><button id="writeBtn">Record/Write [W]</button><button id="resetBtn">Reset [R]</button><button id="fillBtn">Fill/Variation [F]</button>
      </div>
      <div class="pads" id="pads"></div>
      <div class="controls"><label>Master <input id="masterVol" type="range" min="0" max="1" step="0.01"/></label><label>Monitor <input id="monitorVol" type="range" min="0" max="1" step="0.01"/></label>
      <div class="vu"><div id="masterVu"></div></div></div>
    </section>
    <section><h2>LIBRARY Cassette Banks</h2><div id="libraries"></div></section>
  </div>
  <dialog id="help"><p>Transport: Space Play/Stop, S Stop, W Write, R Reset, F Variation toggle. Write mode arms step entry for all lanes (including Accent). Library Audition previews full preset rhythm content without overwriting your project.</p><button id="closeHelp">Close</button></dialog>
</div>`;
app.innerHTML = template;

const q = <T extends Element>(sel: string) => document.querySelector<T>(sel)!;

const updateTransportUI = () => {
  const playing = audio.isPlaying;
  q('#syncLamp').classList.toggle('active', playing);
  q<HTMLButtonElement>('#playBtn').classList.toggle('active', playing);
  q<HTMLButtonElement>('#playBtn').textContent = playing ? 'Stop [Space]' : 'Play [Space]';
};

const updateExtStatus = (status?: string) => {
  const fallback = audio.getExternalDuration() > 0
    ? `Ext loaded (${audio.getExternalDuration().toFixed(1)}s)${audio.isExternalPlaying ? ' • Playing' : ''}`
    : 'No file loaded';
  q('#extStatus').textContent = status ?? fallback;
};

const renderStepGrid = () => {
  const grid = q<HTMLDivElement>('#stepGrid');
  const pat = project.patterns[project.activePattern];
  const steps = pat.variations[project.variation].steps;
  grid.innerHTML = '';
  (Object.keys(steps) as Voice[]).forEach((voice) => {
    const row = document.createElement('div'); row.className = 'row';
    const label = document.createElement('span'); label.textContent = VOICE_LABELS[voice]; row.appendChild(label);
    for (let i = 0; i < 16; i += 1) {
      const b = document.createElement('button');
      b.className = `step ${steps[voice][i] ? 'on' : ''} ${playheadStep === i ? 'play' : ''} ${i >= pat.length ? 'disabled' : ''} ${pat.muteSteps[i] ? 'muted':''}`;
      b.ariaLabel = `${VOICE_LABELS[voice]} step ${i + 1}`;
      b.textContent = String(i + 1);
      b.onclick = () => {
        if (!project.isWriteEnabled) return;
        steps[voice][i] = !steps[voice][i];
        renderStepGrid();
      };
      b.oncontextmenu = (e) => {
        e.preventDefault();
        project.patterns[project.activePattern].muteSteps[i] = !project.patterns[project.activePattern].muteSteps[i];
        renderStepGrid();
      };
      row.appendChild(b);
    }
    grid.appendChild(row);
  });
};

const renderMixer = () => {
  const mixer = q<HTMLDivElement>('#mixer');
  meterFillEls = new Map<string, HTMLDivElement>();
  mixer.innerHTML = '';
  project.mixer.forEach((ch) => {
    const strip = document.createElement('div'); strip.className = 'strip';
    strip.innerHTML = `<h4>${ch.name}</h4>
      <label>Lvl <input data-id="${ch.id}" data-k="level" type="range" min="0" max="1" step="0.01" value="${ch.level}"></label>
      <label>Pan <input data-id="${ch.id}" data-k="pan" type="range" min="-1" max="1" step="0.01" value="${ch.pan}"></label>
      <label>Tone <input data-id="${ch.id}" data-k="tone" type="range" min="-1" max="1" step="0.01" value="${ch.tone}"></label>
      <button data-id="${ch.id}" data-k="mute">${ch.mute ? 'Unmute' : 'Mute'}</button>
      <button data-id="${ch.id}" data-k="solo">${ch.solo ? 'Unsolo' : 'Solo'}</button>
      <div class="meter"><div data-meter="${ch.id}" style="height:${ch.meter * 100}%"></div></div>`;
    mixer.appendChild(strip);
    const meterDiv = strip.querySelector<HTMLDivElement>(`[data-meter="${ch.id}"]`);
    if (meterDiv) meterFillEls.set(ch.id, meterDiv);
  });

  mixer.querySelectorAll<HTMLInputElement>('input').forEach((input) => {
    input.oninput = () => {
      const ch = project.mixer.find((m) => m.id === input.dataset.id)!;
      ch[input.dataset.k as 'level' | 'pan' | 'tone'] = Number(input.value);
      audio.setProjectMix(project);
    };
  });
  mixer.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => {
    btn.onclick = () => {
      const ch = project.mixer.find((m) => m.id === btn.dataset.id)!;
      const key = btn.dataset.k as 'mute'|'solo';
      ch[key] = !ch[key];
      renderMixer();
      audio.setProjectMix(project);
    };
  });
};

const refreshUI = () => {
  q<HTMLInputElement>('#tempo').value = String(project.tempo);
  q('#tempoV').textContent = `${project.tempo} BPM`;
  q<HTMLInputElement>('#swing').value = String(project.swing);
  q('#swingV').textContent = `${Math.round(project.swing * 100)}%`;
  q<HTMLInputElement>('#length').value = String(project.patterns[project.activePattern].length);
  q('#lenV').textContent = `${project.patterns[project.activePattern].length} steps`;
  q<HTMLInputElement>('#projectName').value = project.name;
  q<HTMLInputElement>('#chainInput').value = project.chain.map((i) => i + 1).join(',');
  q<HTMLInputElement>('#chainMode').checked = project.chainMode;
  q<HTMLInputElement>('#masterVol').value = String(project.masterVolume);
  q<HTMLInputElement>('#monitorVol').value = String(project.settings.monitorLevel);

  const sel = q<HTMLSelectElement>('#patternSel');
  sel.innerHTML = project.patterns.map((p, i) => `<option value="${i}" ${i === project.activePattern ? 'selected':''}>${p.name}</option>`).join('');
  q('#varA').classList.toggle('active', project.variation === 'A');
  q('#varB').classList.toggle('active', project.variation === 'B');
  q('#writeBtn').classList.toggle('active', project.isWriteEnabled);

  renderStepGrid();
  renderMixer();
  updateTransportUI();
  updateExtStatus();
};

const renderProjects = async () => {
  const container = q<HTMLDivElement>('#projects');
  const projects = await listProjects();
  container.innerHTML = projects.map((p) => `<div class="projectItem"><b>${p.name}</b> <small>${new Date(p.updatedAt).toLocaleString()}</small>
  <button data-act="load" data-id="${p.id}">Load</button><button data-act="dup" data-id="${p.id}">Duplicate</button><button data-act="del" data-id="${p.id}">Delete</button></div>`).join('');
  container.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    b.onclick = async () => {
      const id = b.dataset.id!;
      if (b.dataset.act === 'load') {
        const found = await getProject(id); if (!found) return; project = found;
      } else if (b.dataset.act === 'dup') {
        const found = await getProject(id); if (!found) return;
        const dup = deepCloneProject(found); dup.id = crypto.randomUUID(); dup.name += ' Copy'; await saveProject(dup);
      } else if (b.dataset.act === 'del') {
        await deleteProject(id);
      }
      refreshUI(); renderProjects();
    };
  });
};

const buildPresetAuditionProject = (presetId: string, bankId: string): Project | null => {
  const bank = LIBRARIES.find((x) => x.id === bankId);
  const preset = bank?.presets.find((x) => x.id === presetId);
  if (!preset) return null;
  const auditionProject = createDefaultProject(`${preset.name} Audition`);
  auditionProject.tempo = preset.tempo;
  auditionProject.swing = preset.swing;
  auditionProject.chainMode = true;
  auditionProject.chain = preset.chain.length ? [...preset.chain] : [0];
  preset.patterns.forEach((p, i) => {
    if (i < auditionProject.patterns.length) Object.assign(auditionProject.patterns[i], structuredClone(p));
  });
  return auditionProject;
};

const renderLibraries = () => {
  q<HTMLDivElement>('#libraries').innerHTML = LIBRARIES.map((bank) => `<details><summary>${bank.name}</summary>
    ${bank.presets.map((preset) => `<div class="libItem"><span>${preset.name}</span><button data-bank="${bank.id}" data-pre="${preset.id}" data-act="aud">Audition</button><button data-bank="${bank.id}" data-pre="${preset.id}" data-act="load">Load</button></div>`).join('')}
  </details>`).join('');
  q<HTMLDivElement>('#libraries').querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    b.onclick = async () => {
      const bank = LIBRARIES.find((x) => x.id === b.dataset.bank)!;
      const preset = bank.presets.find((x) => x.id === b.dataset.pre)!;
      if (b.dataset.act === 'aud') {
        const auditionProject = buildPresetAuditionProject(preset.id, bank.id);
        if (!auditionProject) return;
        const chainPatterns = auditionProject.chain.slice(0, 2);
        const previewSeconds = chainPatterns.reduce((acc, pIdx) => {
          const p = auditionProject.patterns[pIdx] ?? auditionProject.patterns[0];
          const stepDur = (60 / auditionProject.tempo) / 4;
          let patternSeconds = 0;
          for (let s = 0; s < p.length; s += 1) patternSeconds += stepDur + (s % 2 === 1 ? auditionProject.swing * stepDur * 0.5 : 0);
          return acc + patternSeconds;
        }, 0);
        await audio.ensureStarted();
        audio.setProjectMix(project);
        audio.startAudition(auditionProject, Math.max(1.2, previewSeconds));
        updateTransportUI();
      } else {
        project.tempo = preset.tempo;
        project.swing = preset.swing;
        preset.patterns.forEach((p, i) => {
          if (i < project.patterns.length) Object.assign(project.patterns[i], structuredClone(p));
        });
        project.chain = [...preset.chain];
        refreshUI();
      }
    };
  });
};

const setupEvents = () => {
  q<HTMLInputElement>('#tempo').oninput = (e) => { project.tempo = Number((e.target as HTMLInputElement).value); refreshUI(); };
  q<HTMLInputElement>('#swing').oninput = (e) => { project.swing = Number((e.target as HTMLInputElement).value); refreshUI(); };
  q<HTMLSelectElement>('#patternSel').onchange = (e) => { project.activePattern = Number((e.target as HTMLSelectElement).value); refreshUI(); };
  q<HTMLInputElement>('#length').oninput = (e) => { project.patterns[project.activePattern].length = Number((e.target as HTMLInputElement).value); refreshUI(); };
  q('#varA').addEventListener('click', () => { project.variation = 'A'; refreshUI(); });
  q('#varB').addEventListener('click', () => { project.variation = 'B'; refreshUI(); });
  q('#writeBtn').addEventListener('click', () => { project.isWriteEnabled = !project.isWriteEnabled; refreshUI(); });
  q('#clearPattern').addEventListener('click', () => {
    const p = project.patterns[project.activePattern].variations[project.variation].steps;
    Object.keys(p).forEach((k) => (p[k as Voice] = Array(16).fill(false)));
    refreshUI();
  });
  q('#copyPattern').addEventListener('click', () => {
    const p = project.patterns[project.activePattern];
    p.variations.B = structuredClone(p.variations.A);
    refreshUI();
  });

  q('#playBtn').addEventListener('click', async () => {
    await audio.ensureStarted();
    audio.setProjectMix(project);
    if (!audio.isPlaying) audio.play(project);
    else audio.stop();
    updateTransportUI();
  });
  q('#stopBtn').addEventListener('click', () => { audio.stop(); audio.stopAudition(); updateTransportUI(); });
  q('#resetBtn').addEventListener('click', () => {
    playheadStep = -1;
    audio.stop();
    audio.stopAudition();
    audio.resetExternalAudio();
    updateExtStatus();
    refreshUI();
  });
  q('#fillBtn').addEventListener('click', () => { project.variation = project.variation === 'A' ? 'B' : 'A'; refreshUI(); });

  q('#saveProject').addEventListener('click', async () => { project.name = q<HTMLInputElement>('#projectName').value || project.name; await saveProject(project); renderProjects(); });
  q('#newProject').addEventListener('click', () => { project = createDefaultProject('New Program'); refreshUI(); });
  q('#applyChain').addEventListener('click', () => {
    project.chain = q<HTMLInputElement>('#chainInput').value.split(',').map((n) => Math.max(0, Math.min(15, Number(n.trim()) - 1))).filter((n) => Number.isFinite(n));
    if (project.chain.length === 0) project.chain = [project.activePattern];
    refreshUI();
  });
  q<HTMLInputElement>('#chainMode').addEventListener('input', (e) => { project.chainMode = (e.target as HTMLInputElement).checked; });

  q('#exportProject').addEventListener('click', () => {
    if (lastProjectExportUrl) URL.revokeObjectURL(lastProjectExportUrl);
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    lastProjectExportUrl = URL.createObjectURL(blob);
    a.href = lastProjectExportUrl;
    a.download = `${project.name}.json`;
    a.click();
  });
  q<HTMLInputElement>('#importProject').addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0]; if (!file) return;
    project = JSON.parse(await file.text()) as Project;
    refreshUI();
  });

  q('#bounceBtn').addEventListener('click', async () => {
    lastBounce = await renderProjectWav(project);
    if (lastBounceUrl) URL.revokeObjectURL(lastBounceUrl);
    lastBounceUrl = URL.createObjectURL(lastBounce);
    const download = q<HTMLAnchorElement>('#downloadBounce');
    download.href = lastBounceUrl;
    download.textContent = 'Download Ready';
  });
  q('#playBounce').addEventListener('click', async () => {
    if (!lastBounce) return;
    if (lastBounceAudio) {
      lastBounceAudio.pause();
      lastBounceAudio.src = '';
      lastBounceAudio = null;
    }
    if (lastBouncePlaybackUrl) URL.revokeObjectURL(lastBouncePlaybackUrl);
    lastBouncePlaybackUrl = URL.createObjectURL(lastBounce);
    lastBounceAudio = new Audio(lastBouncePlaybackUrl);
    lastBounceAudio.onended = () => {
      if (lastBouncePlaybackUrl) URL.revokeObjectURL(lastBouncePlaybackUrl);
      lastBouncePlaybackUrl = null;
      lastBounceAudio = null;
    };
    await lastBounceAudio.play();
  });

  q<HTMLInputElement>('#masterVol').oninput = (e) => { project.masterVolume = Number((e.target as HTMLInputElement).value); audio.setProjectMix(project); };
  q<HTMLInputElement>('#monitorVol').oninput = (e) => { project.settings.monitorLevel = Number((e.target as HTMLInputElement).value); audio.setProjectMix(project); };

  q<HTMLInputElement>('#extAudioFile').addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    await audio.ensureStarted();
    await audio.loadExternalBuffer(file);
    updateExtStatus(`Ext loaded (${audio.getExternalDuration().toFixed(1)}s)`);
  });
  q('#extPlay').addEventListener('click', async () => {
    if (audio.getExternalDuration() <= 0) return;
    await audio.ensureStarted();
    audio.playExternalAudio();
    updateExtStatus();
  });
  q('#extStop').addEventListener('click', () => {
    audio.stopExternalAudio();
    updateExtStatus();
  });
  q('#extReset').addEventListener('click', () => {
    audio.resetExternalAudio();
    updateExtStatus();
  });

  q('#helpBtn').addEventListener('click', () => q<HTMLDialogElement>('#help').showModal());
  q('#closeHelp').addEventListener('click', () => q<HTMLDialogElement>('#help').close());

  const keyMap: Record<string, () => void> = {
    ' ': () => q<HTMLButtonElement>('#playBtn').click(),
    s: () => q<HTMLButtonElement>('#stopBtn').click(),
    w: () => q<HTMLButtonElement>('#writeBtn').click(),
    r: () => q<HTMLButtonElement>('#resetBtn').click(),
    f: () => q<HTMLButtonElement>('#fillBtn').click()
  };
  window.addEventListener('keydown', (e) => {
    if (document.activeElement?.tagName === 'INPUT') return;
    const fn = keyMap[e.key.toLowerCase()];
    if (fn) { e.preventDefault(); fn(); }
  });

  const pads = q<HTMLDivElement>('#pads');
  (Object.keys(VOICE_LABELS) as Voice[]).filter((v) => v !== 'accent').forEach((voice) => {
    const b = document.createElement('button'); b.textContent = VOICE_LABELS[voice];
    b.onclick = async () => { await audio.ensureStarted(); audio.triggerVoice(voice, 0.9); };
    pads.appendChild(b);
  });

  setInterval(() => {
    const meters = audio.getMeters();
    project.mixer.forEach((ch) => {
      ch.meter = meters[ch.id] ?? 0;
      const meterEl = meterFillEls.get(ch.id);
      if (meterEl) meterEl.style.height = `${ch.meter * 100}%`;
    });
    const vu = (meters.low + meters.snare + meters.hats + meters.perc) / 4;
    q<HTMLDivElement>('#masterVu').style.width = `${Math.round(vu * 100)}%`;
    updateExtStatus();
  }, 140);
};

setupEvents();
refreshUI();
renderProjects();
renderLibraries();
