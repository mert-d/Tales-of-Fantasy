---
description: "Phase 8: Audio & Sound Design — Web Audio API engine, ambient music, event-driven SFX"
---

# Phase 8: Audio & Sound Design

**Goal**: Add immersive audio with ambient music and event-driven sound effects.

## Prerequisites
- Event system (Phase 1) working
- `npm run dev` boots successfully

## Steps

### 8.1 Audio Engine
1. Create `frontend/engine/audio.js`
2. Use Web Audio API:
   - `AudioContext` singleton
   - `playSound(name, volume)` — plays a one-shot SFX
   - `playAmbient(name, volume, loop)` — plays looping background music
   - `setMusicLayer(layer)` — crossfade between music layers:
     - Layer 0: Peaceful (no active wars)
     - Layer 1: Tense (wars declared)
     - Layer 2: Epic (large battles happening)
3. Generate or source audio files:
   - Ambient music: use simple procedural tones or find royalty-free fantasy tracks
   - Store in `frontend/assets/audio/`

### 8.2 Event-Driven SFX
1. In `frontend/main.js`, in the `showNotification` function / sim_event handler:
   - `nation_spawned` → crowd cheer / horn sound
   - `tech_unlocked` / `magic_unlocked` → chime / sparkle sound
   - `building_constructed` → hammer hit sound
   - `cell_conquered` → sword clash
   - `rebellion` → trumpet / alarm
   - `meteor_strike` → explosion / thunder crack
   - `war_declared` → war drums
   - `alliance_formed` → peaceful chime
2. Trigger sounds via `audio.playSound('event_name')` calls
3. User should be able to toggle audio on/off (add a mute button to UI)

### 8.3 Ambient Volume Control
1. Add a volume slider to the time controls panel or a settings gear icon
2. Separate sliders for Music and SFX

## Verification
1. Open the game — ambient music starts playing after first user interaction (browser requirement)
2. Spawn a nation → hear horn/cheer sound
3. Let simulation tick → hear chimes for tech unlocks
4. Trigger meteor → hear explosion
5. Mute button silences all audio
