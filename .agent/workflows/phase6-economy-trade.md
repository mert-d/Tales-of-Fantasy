---
description: "Phase 6: Economy & Trade — Trade routes, markets, resource pricing, economy map mode"
---

# Phase 6: Economy & Trade

**Goal**: Add trade routes between nations, market mechanics, and an economy map mode.

## Prerequisites
- Phase 4 (Diplomacy) completed for allied trade bonuses
- `cargo build --release` succeeds

## Steps

### 6.1 Trade Routes
1. Create `src/simulation/trade.rs`
2. Implement `tick_trade`:
   - For each pair of allied/neutral nations with shared borders or harbors:
     - Calculate trade value = `min(nation_A.gold, nation_B.gold) * 0.05`
     - Both nations receive the trade value as bonus gold income
     - Routes follow roads/harbors for bonus multiplier
   - Store active trade routes in a compact format
3. Wire into scheduler after economy phase

### 6.2 Market & Resource Enhancement
1. In `src/simulation/tech_magic.rs` `tick_economy`:
   - Markets boost gold from ALL resource-producing cells in radius 2
   - Strategic resources (Mithril, Dragonbone) provide 3× gold value
   - Resource scarcity: if a nation lacks Iron but neighbor has it → trade bonus

### 6.3 Economy Map Mode
1. In `frontend/engine/map-modes.js`:
   - Add `MapMode.ECONOMY = 4`
   - Color cells by gold output: red (poor) → yellow (moderate) → green (rich)
   - Overlay trade route lines between connected capitals
2. Add "Economy" button to `frontend/index.html` map modes panel
3. Update `frontend/main.js` to handle the new map mode

## Verification
// turbo
1. `cargo build --release`
2. Spawn 2+ nations → let them become neighbors → verify gold income increases from trade
3. Switch to Economy map mode → verify heatmap coloring
4. Verify markets boost nearby cell income
