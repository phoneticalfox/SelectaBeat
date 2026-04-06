# RCA SelectaBeat

RCA SelectaBeat is a static, browser-only, late-1970s-inspired rhythm workstation and arrangement console. It combines:

- 16-step drum programming (8 voices)
- A/B variations, step mute, tempo/swing, and pattern length controls
- 16 pattern slots and chain-based song arrangement
- Program cassette metaphor for local project save/load using IndexedDB
- Library cassette banks with factory starter presets
- Compact mixer strips (level, pan, tone, mute, solo) + master/monitor output controls
- Sync deck with in-app bounce playback and WAV export
- Transport controls + keyboard shortcuts + live audition pads

## Stack

- **Vite + TypeScript** (static front-end build)
- **Web Audio API** for synthesis, sequencing playback, and metering
- **IndexedDB** for local project persistence
- **OfflineAudioContext** for WAV rough-mix rendering/export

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

## Project storage model

Projects are saved in browser IndexedDB database `rca-selectabeat-db`, store `projects`.
Each saved project includes:

- Pattern data (all 16 patterns)
- Variation data (A/B)
- Song chain + chain mode state
- Tempo/swing/master/monitor controls
- Mixer channel state (level/pan/tone/mute/solo)
- Global settings and metadata

Also supported:

- Export full project as JSON file
- Import project JSON file back into app state

## Factory libraries (LIBRARY cassette)

Seeded preset banks:

- Rock
- Disco
- Latin
- March
- Educational
- Commercial Cues

Each bank contains starter rhythm content that can be auditioned and loaded into the current project.

## Bounce/export

Sync Deck provides:

- `Bounce Song to WAV` — renders the current arrangement to stereo WAV in-browser
- `Play Last Bounce` — auditions rendered result in-app
- `Download Ready` link once bounce exists

No backend services are used.
