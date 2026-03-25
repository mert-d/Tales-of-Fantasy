---
description: "Phase 7: Visual Polish & UX — Minimap, particles, ambient animations, frustum culling, nation banners"
---

# Phase 7: Visual Polish & UX

**Goal**: Make the game look and feel AAA with minimap, particles, ambient hex animations, and performance optimizations.

## Prerequisites
- Core gameplay phases (1-3) completed
- `cargo build --release` succeeds

## Steps

### 7.1 Minimap
1. Create `frontend/engine/minimap.js`
   - Small Canvas2D (200x200px) in bottom-left corner
   - Render downscaled map using biome/political colors
   - Draw white rectangle showing current camera viewport
   - Click anywhere on minimap → camera jumps to that position
2. Add `<canvas id="minimap-canvas">` to `frontend/index.html`
3. Style in `frontend/styles.css`: position absolute, bottom-left, glass-panel border
4. Wire in `frontend/main.js`: update minimap each frame

### 7.2 Frustum Culling
1. In `frontend/engine/renderer.js`:
   - Before uploading instance data, calculate visible hex bounds from camera position + zoom
   - Only include hexes within `camera ± (viewport_size / zoom) + margin`
   - Create a culled index array, upload only visible instances
   - This dramatically reduces GPU draw calls on large maps

### 7.3 GPU Particle System
1. Create `frontend/engine/particles.js`
   - WebGL particle billboards using instanced rendering
   - Particle types:
     - Fire embers (volcanic biomes) — orange/red, rising
     - Magic sparkles (leylines/magic forest) — purple/cyan, orbiting
     - Snow (snow/tundra biomes) — white, falling
     - Combat sparks — yellow/orange, burst pattern
     - Meteor trail — trailing fire particles
2. Wire into `renderer.js` as additional render pass after hex pass

### 7.4 Ambient Hex Animations
1. In `frontend/engine/shaders.js`:
   - Add `u_time` uniform to hex vertex/fragment shaders
   - Water hexes: subtle sine-wave color pulsing (simulates waves)
   - Magic forest: slow glow pulsing (purple/pink shimmer)
   - Volcanic: flicker effect (random brightness variation)
2. Upload biome data to shader via additional instance attribute

### 7.5 Nation Banners at Capitals
1. In `frontend/engine/overlay.js`:
   - For each active nation, draw a banner at the capital cell position
   - Banner shows: nation name, population count, small race icon
   - Scale with zoom but clamp minimum size for readability
   - Add subtle drop shadow for legibility

### 7.6 Improved Hex Shading
1. In hex fragment shader:
   - Add hex-edge darkening: darken pixels near the edge of each hex for a subtle border
   - Add height-based pseudo-3D shadow: higher elevation cells cast shadow on lower neighbors

## Verification
1. Run the game and verify minimap renders in corner, click-to-navigate works
2. Zoom out to full map — verify FPS is smooth (frustum culling working)
3. Verify particles on volcanic/magic/snow biomes
4. Verify nation banners visible at capital cities
5. Verify water hexes have subtle animation
