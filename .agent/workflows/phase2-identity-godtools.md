---
description: "Phase 2: Procedural Identity & God Tools — Nation names, meteor, raise mountain, plague, terraform"
---

# Phase 2: Procedural Identity & God Tools

**Goal**: Give nations unique procedural names and implement all god tool powers.

## Prerequisites
- Phase 1 completed (assets loading, tooltip working, cultural map mode)
- `cargo build --release` succeeds

## Steps

### 2.1 Procedural Nation Names
1. Create `src/world/names.rs` with race-themed syllable tables:
   - Human: prefixes like "West", "Kings", "Val", "Storm" + suffixes like "march", "port", "more", "haven"
   - Elven: "Thalass", "Lor", "Sylv", "Aur" + "iel", "andor", "aris", "wen"
   - Dwarven: "Iron", "Deep", "Stone", "Hammer" + "hold", "forge", "crag", "delve"
   - Orcish: "Gruk", "Blood", "Skull", "War" + "mar", "fang", "crag", "rok"
   - Undead: "Necr", "Dusk", "Grim", "Shadow" + "oth", "hollow", "veil", "tomb"
2. Add a `pub fn generate_name(race_id: u8, seed: u32) -> String` function
3. Update `src/world/mod.rs` to export `names`
4. Update `src/simulation/demographics.rs` `spawn_nation` — if name is empty, auto-generate
5. Update `src/api/ffi.rs` `sim_spawn_nation` — pass generated name
6. Update `frontend/main.js` leaderboard to show real nation names
7. Update tooltip to show nation name for owned cells

### 2.2 God Tool: Meteor Strike
1. Add `sim_meteor_strike(core_ptr, cell_id, radius)` to `src/api/ffi.rs`:
   - For each cell within `radius` hexes of `cell_id`:
     - Set biome to `BIOME_VOLCANIC`
     - Set population to 0, garrison to 0
     - Clear all buildings (`building_mask = 0`)
     - Set elevation to 0.9
   - Emit "meteor_strike" event with cell_id and radius
2. Add FFI binding in `frontend/bridge.js`
3. Wire the "meteor" god tool button in `frontend/main.js` to call `sim_meteor_strike`
4. Trigger `renderer.effects.triggerShake(30)` and `renderer.effects.triggerFlash()` on meteor

### 2.3 God Tool: Raise Mountain
1. Add `sim_raise_mountain(core_ptr, cell_id, radius)` to `src/api/ffi.rs`:
   - For each cell within `radius` hexes:
     - Set elevation > 0.9
     - Set biome to `BIOME_MOUNTAIN`
     - Recalculate `movement_cost` and `base_defense`
   - Emit "raise_mountain" event
2. Add FFI binding in `frontend/bridge.js`
3. Wire the "mountain" god tool button in `frontend/main.js`

### 2.4 God Tool: Plague
1. Add a new button to `frontend/index.html` toolbar: `☠️ Plague`
2. Add `sim_plague(core_ptr, cell_id, radius)` to `src/api/ffi.rs`:
   - Kills 50% population in radius
   - Sets a `plague_timer` on affected cells (if field exists, else use existing fields creatively)
   - Emit "plague" event
3. Wire in bridge.js and main.js

### 2.5 God Tool: Terraform Biome
1. Add a new button + biome dropdown to `frontend/index.html`
2. Add `sim_set_biome(core_ptr, cell_id, biome_id)` to `src/api/ffi.rs`:
   - Sets biome, recalculates fertility, movement_cost, base_defense
3. Wire in bridge.js and main.js — click on map with terraform tool selected paints the chosen biome

## Verification
// turbo
1. `cargo build --release` — no errors
2. `npm run dev` → spawn nation → verify it has a procedural name in leaderboard
3. Select Meteor tool → click map → verify volcanic crater, screen shake, flash
4. Select Raise Mountain → click map → verify mountain hex appears
5. Verify toast notifications fire for each god action
