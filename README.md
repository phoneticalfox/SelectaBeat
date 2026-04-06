# RCA SelectaBeat

RCA SelectaBeat is a static, browser-only, late-1970s-inspired rhythm workstation and arrangement console.

## What it does

- 16-step programming across 8 lanes (including programmable **Accent**)
- A/B variations, per-pattern length, step mutes, tempo, and swing
- 16 pattern slots and chain playback arrangement
- Library cassette banks with **real preset audition** (full rhythm preview, no project overwrite)
- Mixer buses for low/snare/hats/perc plus a working **External In** bus
- Local project save/load (IndexedDB), JSON import/export
- Browser-side WAV bounce + bounce playback/download

## External In (browser-only)

Use the controls under **INPUT MIXER**:

1. Load a local audio file (`audio/*`)
2. Play/Stop/Rewind it
3. Mix it via the existing **External In** strip (level/pan/tone/mute/solo)

No backend or uploads are used.

## Stack

- Vite + TypeScript
- Web Audio API (live synthesis, sequencing, external file playback, meters)
- IndexedDB (local persistence)
- OfflineAudioContext (WAV rendering)

## Run locally

```bash
npm install
npm run dev
```

Build static output:

```bash
npm run build
```

Vite emits static files to `dist/` suitable for static hosting.
