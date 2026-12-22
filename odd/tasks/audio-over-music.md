Objective: make the timer tones and the voice announcements audible while other music plays, on Android and iPhone.
Branch: feat/audio-over-music, from main at b8fe4cd. Exploration map (2026-12-21): L2. iOS research: L3.

## Specs

- S1. Problem (user): "hay un problema con el audio al usar la app, nunca pensamos en usar la app cuando tenemos reproduciendo musica de fondo y a su vez este se escucha muy bajo, veamos como podriamos mejorar todo lo que tenemos"
- S2. Devices (user): "se usan en ambos" (Android and iPhone).
- S3. Symptom (user): "los pitidos y la vos casi no se oyen, no comprobe si la musica se corta o no suena nada"
- S4. Scope (user): "lleguemos a todos". These are the four proposed improvements:
  - (1) tones with more presence (higher gain plus a compressor, longer tones, higher frequencies);
  - (2) a volume control in "Ajuste de sonidos";
  - (3) a short beep before each voice announcement;
  - (4) iPhone `navigator.audioSession` handling.

## Decisions (agent-owned, proposed to the user)

- D1. All tones go through one master chain: per-tone gain, then a volume gain, then a DynamicsCompressor, then the output. Tones move up to about 1-2.6 kHz and last a little longer; each cue keeps its shape, and rest stays the lowest.
- D2. A `volume` setting runs from 0 to 100 in steps of 10, default 100. It is stored with the other sound settings per device; a missing or invalid value means 100. It scales both the tones and the voice (`utterance.volume`). The level is passed by the controller on each `play` and `say`.
- D3. A new switch, "Pitido antes de la voz", defaults to on and needs the voice. When an announcement plays and no tone plays at that moment, a short `attention` tone plays first. Spoken 3-2-1 numbers get no beep.
- D4. When `navigator.audioSession` exists (iOS 17+), the cue player sets `type = "transient"` on unlock. Browsers without it are unchanged.
  - Reason: under the default type, `ambient`, the silent switch mutes Web Audio (WebKit bug 237322). `playback` would pause the music. `transient` is meant to play over other audio and may duck it.
  - Real iPhone behaviour is unverified; the user checks it on the phone.

## Tasks

- [x] T1 (S1, S3, S4.1, D1) Louder tones: master chain with a compressor and the new tone table; unit test the cue player with a fake AudioContext. Route: inline, test-first. Commit: this commit (see L4)
- [ ] T2 (S4.2, S4.3, D2, D3) Volume setting and the beep before voice: domain parse, controller passes the volume and plays `attention`, adapters apply the volume, settings screen slider and switch, i18n, e2e update. Route: inline, test-first. Commit:
- [ ] T3 (S4.4, D4) iOS audio session: feature-detected `transient` on unlock, local type, unit test. Route: inline, test-first. Commit:
- [ ] T4 (S2, S3) Device check: preview channel (only with the user's OK), the user tries it with music on Android and iPhone, including the silent switch. Route: user. Evidence:

## Log

- L1 (2026-12-21): User's request verbatim: "esos pendiente para no manchar y perder contexto lo dejaremos quiero y vamos por otra cosa, hay un problema con el audio al usar la app, nunca pensamos en usar la app cuando tenemos reproduciendo musica de fondo y a su vez este se escucha muy bajo, veamos como podriamos mejorar todo lo que tenemos". Answers: "1. se usan en ambos 2. los pitidos y la vos casi no se oyen, no comprobe si la musica se corta o no suena nada 3. lleguemos a todos".
- L2 (2026-12-21): gentle-ai-explore map:
  - The cue player is in browserTimerAdapters.ts:13-66: square oscillators at a fixed gain of 0.25 straight to the destination; tick 880 Hz for 0.12 s, rest 523 Hz; there is no compressor or volume.
  - The system voice is at :71-100: rate, pitch and volume are never set.
  - The adapters are built once in main.tsx:57-65.
  - Ports are in ports.ts:8-34. Cues and announcements are in cues.ts. The controller's perform (timerController.ts:82-86) plays the tone, then speaks with no delay.
  - Sound settings (soundSettings.ts) are all booleans and parsed per key. They are stored in localStorage `sportime.soundSettings`.
  - SettingsScreen.tsx:36-50 loops boolean switches, with NEEDS_VOICE. The i18n `soundOptions` is typed off `keyof SoundSettings`.
  - There is no unit test for the cue player and no AudioContext fake. e2e/soundSettings.spec.ts counts OscillatorNode starts and asserts toneCount 0 with interval sound off and voice on.
  - Nothing uses mediaSession or audioSession.
- L3 (2026-12-21): iOS research:
  - The W3C Audio Session spec and MDN: an AudioContext defaults to `ambient` (mixes); `playback` and `transient-solo` are exclusive and pause other audio; `transient` "usually plays on top of other audio and may cause it to duck".
  - WebKit bug 237322 (jya): "By default the type is `ambient` and so audio will be muted if the phone is muted"; "Since iOS 17, you can set the audio session type to "playback"".
  - Ducking and silent-switch behaviour under `transient` was not found in any source.
- L4 (2026-12-21): T1 done inline:
  - The tone peak went from 0.25 to 0.8, about +10 dB. Tones moved to 1319-2637 Hz (rest still the lowest) and got about 25% longer. One shared limiter (DynamicsCompressor: threshold -6, ratio 20) sits in front of the destination.
  - New src/timer/infrastructure/cuePlayer.test.ts, with a fake AudioContext that follows each tone to the output. RED was 3 failed / 2 passed; GREEN was 5/5.
  - Full suite: 1773/1774. The one failure is SessionDetail "stops adding exercises at 150", which timed out at 5 s on this slower machine; it passes alone with --testTimeout=60000 and is unrelated. vp check passes.
  - node_modules had to be rebuilt with `CI=true vp install`: it came from another PC, and qrcode-generator was missing.
