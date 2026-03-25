---
description: "Phase 1: Foundation Fix & Polish — Fix broken assets, complete cultural map mode, biome tooltips"
---

# Phase 1: Foundation Fix & Polish

**Goal**: Make everything that currently exists work correctly and look polished.

## Prerequisites
- `cargo build --release` must succeed
- `npm run dev` in `frontend/` must boot the bridge + http-server

## Steps

### 1.1 Fix Asset Loading
The overlay icons (castle.png, village.png, combat.png) in `frontend/assets/` fail to load in the browser.

1. Open `frontend/engine/overlay.js`
2. Verify the `src` paths at lines 20-22 resolve correctly from the http-server root
3. The http-server serves from `frontend/`, so paths should be `assets/castle.png` (relative)
4. If current PNG assets are corrupted or wrong format, generate new pixel-art style icons:
   - `castle.png` — A small fortress/castle icon, 64x64, transparent background
   - `village.png` — A small village/houses icon, 64x64, transparent background  
   - `combat.png` — Crossed swords or explosion icon, 64x64, transparent background
5. Test by running `npm run dev` and spawning a nation — icons should appear on populated cells

### 1.2 Complete Cultural Map Mode
Currently `MapMode.CULTURAL` in `frontend/engine/map-modes.js` (line 146-148) is a stub returning solid gray.

1. Open `frontend/engine/map-modes.js`
2. In the `getCellColor` function under `MapMode.CULTURAL`:
   - Read `buffers.culture` (culture_id per cell, i16, same as owner_id format)
   - Map culture_id to `NationColors[culture_id + 1]` (same palette as political)
   - Darken unclaimed/ocean cells
3. Open `frontend/bridge.js`
   - Add `sim_get_culture_buffer` FFI binding: `lib.func('sim_get_culture_buffer', 'int16*', ['void*'])`
   - Store pointer in `buffers.culture`
   - Add culture buffer to `get_all_dynamic_buffers` handler
4. Open `src/api/ffi.rs`
   - Add `sim_get_culture_buffer` export that returns `core.cells.culture_id.as_ptr()`
5. Rebuild: `cargo build --release`

### 1.3 Biome Names in Tooltip
1. Open `frontend/engine/map-modes.js`
2. Add a `BIOME_NAMES` array (export it):
```javascript
export const BIOME_NAMES = [
    'Ocean', 'Lake', 'Beach', 'Desert', 'Savanna', 'Grassland',
    'Forest', 'Rainforest', 'Taiga', 'Tundra', 'Snow', 'Mountain',
    'Swamp', 'Volcanic', 'Magic Forest', 'Crystal Caves',
    'Corrupted Wastes', 'Glowing Underdark'
];
```
3. Open `frontend/main.js` — in the tooltip update logic:
   - Import `BIOME_NAMES`
   - Set `#tt-biome` text to `BIOME_NAMES[biomeId]`
   - Show building names from building_mask (Farm, Fortress, Mine, etc.)
   - Show resource icons from resource_mask

### 1.4 Remove Duplicate Constant
1. Open `src/core/constants.rs`
2. Delete line 18: `pub const BIOME_TAIN: u8 = 10;`
3. Rebuild: `cargo build --release`

## Verification
// turbo
1. Run `cargo build --release` — must succeed with no errors
2. Run `npm run dev` in `frontend/`
3. Open `http://127.0.0.1:8080`
4. Verify: terrain map renders with hex grid
5. Spawn a nation — verify castle/village icons appear on the overlay
6. Hover over cells — tooltip shows biome name, owner, population
7. Switch to Cultural map mode — shows colored cells by culture
8. Check browser console for zero errors
