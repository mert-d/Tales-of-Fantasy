---
description: "Phase 4: Diplomacy & Relations — Alliances, war declarations, vassals, diplomatic AI"
---

# Phase 4: Diplomacy & Relations

**Goal**: Implement a full diplomacy system with AI-driven alliance formation and war declarations.

## Prerequisites
- Phase 3 completed (army system working)
- `cargo build --release` succeeds

## Steps

### 4.1 Diplomacy Engine
1. Create `src/simulation/diplomacy.rs`
2. Define relation states (already in constants.rs):
   - `DIPLO_WAR = -1`, `DIPLO_NEUTRAL = 0`, `DIPLO_ALLY = 1`
   - Add new: `DIPLO_NON_AGGRESSION = 2`, `DIPLO_VASSAL = 3`
3. Implement `tick_diplomacy(nations: &mut NationStore, cb)`:
   - For each pair of active nations, calculate a `relation_score`:
     - Shared border length → -1 per border cell (tension)
     - Power differential → large difference = fear/respect
     - Shared enemies → +10 per common war target
     - Trade value → +5 per trade route (Phase 6)
     - Cultural similarity → +5 if same race
   - If relation_score > threshold → propose alliance
   - If relation_score < negative threshold → declare war
   - Emit diplomacy events: "alliance_formed", "war_declared", "peace_treaty"
4. Wire into scheduler as Phase 4.5 (after AI strategy, before expansion)

### 4.2 Alliance Mechanics
- Allied nations: armies cannot attack each other
- Allied nations: shared vision (optional)
- Allied nations: small trade bonus (+10% gold income)
- Alliance breaks if one nation attacks the other's cells

### 4.3 Vassal Mechanics (Stretch)
- Very weak nations adjacent to very strong ones become vassals
- Vassals pay 20% gold to overlord
- Vassals contribute military support in wars
- Vassals can rebel if overlord weakens

### 4.4 AI Strategy Integration
1. Update `src/ai/strategy.rs`:
   - FORTIFY score boosted when allied (safe borders)
   - CONQUER score boosted when enemy is at war with someone else
   - SURVIVE score boosted when outnumbered by hostile neighbors

### 4.5 Diplomacy UI
1. In `frontend/main.js`, when clicking a nation row in leaderboard:
   - Show a diplomacy panel with relation status, power comparison
   - List active treaties
2. Color leaderboard rows: green tint for allies, red tint for war targets

## Verification
// turbo
1. `cargo build --release` — no errors
2. `npm run dev` → spawn 4+ nations → let simulation run
3. Verify alliances form between similar-race nations
4. Verify wars declared against weaker neighbors
5. Verify allied armies don't attack each other
6. Verify diplomacy events in toast notifications
