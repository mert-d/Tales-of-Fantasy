---
description: "Phase 5: Cultural Diffusion & Religion — Culture spread, assimilation, religious buffs"
---

# Phase 5: Cultural Diffusion & Religion

**Goal**: Add soft power mechanics — culture spreads and assimilates, religions provide buffs and conflict.

## Prerequisites
- Phase 1 (Cultural map mode) completed
- Phase 4 (Diplomacy) completed
- `cargo build --release` succeeds

## Steps

### 5.1 Cultural Diffusion
1. In `src/simulation/stability.rs`, add `tick_cultural_diffusion`:
   - Each tick, owned cells spread their owner's culture to adjacent cells with probability based on:
     - Population ratio (more population = faster spread)
     - Distance from capital (closer = faster)
     - Shared race bonus
   - Conquered cells retain original culture for ~50 ticks, then gradually assimilate
   - Cultural match reduces revolt_risk by 0.1
   - Cultural mismatch increases revolt_risk by 0.2
2. Wire into scheduler after stability phase

### 5.2 Religion System
1. Create `src/simulation/religion.rs`
2. Define 8 religions in constants.rs:
   - `RELIGION_SOLAR` — growth bonus
   - `RELIGION_NATURE` — fertility bonus
   - `RELIGION_WAR` — combat bonus
   - `RELIGION_ARCANE` — magic bonus
   - `RELIGION_TRADE` — gold bonus
   - `RELIGION_DEATH` — undead-themed, necromancy bonus
   - `RELIGION_FORGE` — building cost reduction
   - `RELIGION_SEA` — movement bonus on water
3. Add `religion_id` to CellStore and `state_religion` to NationStore
4. Temples spread religion to nearby cells (radius 3)
5. Religious unity (>80% same religion) = +10% stability
6. Religious conflict (mixed religions) = +revolt risk

### 5.3 Cultural Map Mode Enhancement
1. In `frontend/engine/map-modes.js`:
   - Show gradient blending where two cultures meet
   - Add religion overlay option (icons on temple cells)

## Verification
// turbo
1. `cargo build --release`
2. Spawn nations → let them conquer enemy territory
3. Switch to Cultural map mode → verify conquered cells slowly change color
4. Verify revolt risk decreases as culture assimilates
5. Verify temples spread religion to nearby cells
