# Fantasy Map Simulator — AAA Game Master Plan

A WorldBox × Dwarf Fortress inspired fantasy civilization simulator built on a **Rust backend** (SoA ECS, FFI via `koffi`) and a **WebGL2 + Canvas2D frontend** connected over WebSocket.

---

## Current State (What We Have)

| Layer | Status | Details |
|-------|--------|---------|
| **World Generation** | ✅ Solid | FBM noise → 18 biomes, elevation/moisture/temperature, 11 resource types, hex grid |
| **ECS / Data Model** | ✅ Solid | SoA `CellStore` (30+ fields), `NationStore` (25+ fields), 5 races with trait modifiers |
| **Rendering** | ✅ Good | WebGL2 instanced hex renderer (65k+ cells), MRT FBO for SDF border post-process, camera shake, whiteout flash |
| **Overlay** | ⚠️ Partial | Canvas2D overlay with icon rendering (castle/village/combat), but **icons fail to load** (path issue) |
| **Map Modes** | ⚠️ Partial | Terrain ✅, Political ✅, Logistics ✅, Cultural ❌ stub |
| **Demographics** | ✅ Working | Logistic growth, carrying capacity, starvation, ambient migration |
| **Logistics** | ✅ Working | BFS supply chains from capital, distance tracking |
| **AI** | ✅ Basic | Utility-scoring for 5 strategies, drives construction |
| **Construction** | ✅ Working | AI builds farms/fortress/mine/academy based on strategy |
| **Tech & Magic** | ✅ Working | DAG-based auto-unlock, 8 tech + 8 magic nodes with passive modifiers |
| **Warfare** | ⚠️ Stub | Influence-based expansion only; garrison attrition placeholder; no army entities |
| **Stability** | ✅ Working | Revolt risk tracking, rebellion spawning |
| **Diplomacy** | ❌ Missing | Constants defined but no logic |
| **Event System** | ✅ Working | C-ABI callback → bridge.js → WebSocket → Toast notifications |
| **God Tools** | ⚠️ Stub | Spawn Nation works; Meteor & Raise Mountain are UI-only |
| **UI** | ✅ Good | Glassmorphism panels, leaderboard, time controls, tooltip |
| **Audio** | ❌ Missing | No sound at all |
| **Names** | ❌ Missing | Nations use hardcoded "Nation X" |

---

## Architecture Diagram

```mermaid
graph TB
    subgraph Rust["Rust Backend (fantasy_map_simulator.dll)"]
        WG[WorldGen<br/>FBM Noise] --> ECS[SoA ECS<br/>CellStore + NationStore]
        ECS --> SCH[Tick Scheduler<br/>9 Phases]
        SCH --> DEM[Demographics]
        SCH --> CON[Construction]
        SCH --> LOG[Logistics]
        SCH --> ECO[Economy]
        SCH --> AI[AI Strategy]
        SCH --> EXP[Expansion]
        SCH --> WAR[Warfare]
        SCH --> TM[Tech/Magic]
        SCH --> STB[Stability]
        ECS --> FFI[C-ABI FFI Layer]
        FFI --> EVT[Event Callback]
    end

    subgraph Bridge["Node.js Bridge (bridge.js)"]
        FFI --> KOF[Koffi FFI]
        KOF --> WS[WebSocket Server :9800]
        EVT --> WS
    end

    subgraph Frontend["Browser Frontend"]
        WS --> MAIN[main.js<br/>Game Loop]
        MAIN --> GL[WebGL2 Renderer<br/>Instanced Hexes + SDF Borders]
        MAIN --> OVR[Canvas2D Overlay<br/>Icons + Floating Text]
        MAIN --> UI[HTML/CSS UI<br/>Glassmorphism Panels]
        MAIN --> AUD[Audio Engine]
    end
```

---

## Master Implementation Roadmap

### 🔴 Phase 1: Foundation Fix & Polish (Priority: CRITICAL)
> *Make what we have actually work beautifully*

#### 1.1 Fix Asset Loading
- **Problem**: Overlay icons (castle.png, village.png, combat.png) fail to load
- **Fix**: Verify asset paths resolve correctly from the http-server root
- **Generate** proper pixel-art style icons with transparency if current ones are broken
- Files: `frontend/engine/overlay.js`, `frontend/assets/`

#### 1.2 Add `#notification-container` to HTML
- Already in `index.html` ✅ — verify CSS positioning works end-to-end

#### 1.3 Cultural Map Mode
- Implement culture_id color mapping in `map-modes.js`
- Send `culture_id` buffer from bridge
- Wire into bridge.js `get_buffer` and `get_all_dynamic_buffers`
- Files: `frontend/engine/map-modes.js`, `frontend/bridge.js`

#### 1.4 Biome Names in Tooltip
- Add `BIOME_NAMES` lookup array in `map-modes.js`
- Show biome name, building names, resource icons in tooltip
- Files: `frontend/engine/map-modes.js`, `frontend/main.js`, `frontend/index.html`

#### 1.5 Remove Duplicate Constant
- Delete `BIOME_TAIN` (line 18 of `constants.rs`)

---

### 🟡 Phase 2: Procedural Identity & God Tools
> *Give nations personality and players true god powers*

#### 2.1 Procedural Nation Names
- **[NEW]** `src/world/names.rs` — race-themed syllable tables
  - Human: *Westmarch*, *Kingsport*, *Valmore*
  - Elven: *Thalassiel*, *Lorandor*, *Sylvaris*
  - Dwarven: *Ironhold*, *Deepforge*, *Stonecrag*
  - Orcish: *Grukmar*, *Bloodfang*, *Skullcrag*
  - Undead: *Necroth*, *Duskhollow*, *Grimveil*
- Wire into `spawn_nation` — auto-generate if no name given
- Show real names in leaderboard + tooltip
- Files: `src/world/names.rs`, `src/simulation/demographics.rs`, `frontend/main.js`

#### 2.2 God Tool: Meteor Strike
- **[NEW]** `sim_meteor_strike(core, cell_id, radius)` in FFI
- Sets biome to VOLCANIC, kills population, destroys buildings in radius
- Triggers screen shake + whiteout flash + `meteor` event
- Files: `src/api/ffi.rs`, `frontend/bridge.js`, `frontend/main.js`

#### 2.3 God Tool: Raise Mountain
- **[NEW]** `sim_raise_mountain(core, cell_id, radius)` in FFI
- Sets elevation > 0.9, biome to MOUNTAIN, recalculates movement cost
- Files: `src/api/ffi.rs`, `frontend/bridge.js`

#### 2.4 God Tool: Plague / Famine / Bless
- Expand toolbar with 3 more god powers
- Plague: kills 50% population in radius, spreads to neighbors
- Famine: sets fertility to 0 temporarily
- Bless: doubles growth rate for N ticks
- Files: `src/api/ffi.rs`, `frontend/index.html`, `frontend/main.js`

#### 2.5 God Tool: Terraform Biome
- Click-and-paint biome type onto cells
- Dropdown selector for target biome
- Files: `src/api/ffi.rs`, `frontend/main.js`

---

### 🟢 Phase 3: Real Warfare & Armies
> *Replace the influence-only expansion with actual military units*

#### 3.1 Army Entity System
- **[NEW]** `src/simulation/army.rs`
  - `ArmyStore`: SoA with position, size, owner, target, morale, supply
  - Nations recruit from population at border cells (costs population + gold)
  - Armies move along hex pathfinding flow fields toward targets
  - Movement speed modified by terrain, tech, race traits
- Wire into scheduler as new Phase 5.5 (between Expansion and Warfare)

#### 3.2 Combat Resolution
- Lanchester Square Law: `dA/dt = -β × B²` with modifiers
  - Terrain defense bonus (mountains = 2×, forests = 1.5×)
  - Tech bonus (Steel = +25%, Engineering = +10%)
  - Race bonus (Orc combat = 1.25×)
  - Garrison + Fortress bonus
  - Supply efficiency multiplier
- Defeated armies → population loss at origin cells
- Victorious armies → claim territory

#### 3.3 Army Visualization
- Render army tokens on overlay (Canvas2D)
- Animated movement between hexes
- Combat clash effects (particle sparks)
- Army size indicator (small/medium/large icon variants)
- Files: `frontend/engine/overlay.js`

#### 3.4 War Declaration System
- Nations must declare war before armies can attack
- AI evaluates war targets based on power differential + shared borders
- Peace treaties after sustained losses

---

### 🔵 Phase 4: Diplomacy & Relations
> *Alliances, trade, and political intrigue*

#### 4.1 Diplomacy Engine
- **[NEW]** `src/simulation/diplomacy.rs`
  - Tick-based relation scoring: border proximity, power differential, shared enemies, trade value
  - States: WAR (-1), NEUTRAL (0), NON_AGGRESSION (1), ALLIANCE (2), VASSAL (3)
  - Alliance benefits: shared borders don't generate armies, trade bonuses
  - Vassal mechanics: tributary gold flow, military support
- Wire `nations.relations` matrix into all combat checks

#### 4.2 Diplomacy UI
- Clicking a nation in leaderboard opens a relation panel
- Show: relation score, active treaties, trade value, military strength comparison
- Diplomatic history feed (via event system)

#### 4.3 AI Diplomacy Evaluation
- Modify `strategy.rs` to factor in allies/enemies
- Allies boost FORTIFY score (safe borders)
- Enemies boost CONQUER score
- Weak neighbors with no allies → prime conquest targets

---

### 🟣 Phase 5: Cultural Diffusion & Religion
> *Soft power, assimilation, and cultural identity*

#### 5.1 Cultural Diffusion System
- In `stability.rs`, culture spreads outward from capitals each tick
- Conquered cells retain original culture for N ticks, then assimilate
- Cultural compatibility reduces revolt risk
- Cultural mismatch increases revolt risk
- Files: `src/simulation/stability.rs`

#### 5.2 Religion System (Stretch)
- **[NEW]** `src/simulation/religion.rs`
  - 8 fantasy religions with unique buffs
  - Temples spread religion to nearby cells
  - Religious unity = stability bonus
  - Religious conflict = revolt risk + casus belli

#### 5.3 Cultural Map Mode (Full Implementation)
- Color cells by culture_id
- Show cultural borders (different from political borders)
- Cultural diffusion visualization (gradient blending)
- Files: `frontend/engine/map-modes.js`

---

### 🟤 Phase 6: Economy & Trade
> *Gold must flow*

#### 6.1 Trade Routes
- **[NEW]** `src/simulation/trade.rs`
  - Auto-generate trade routes between allied/neutral nations
  - Routes follow roads/harbors, avoid hostile territory
  - Income scales with route length × partner economy
  - Harbors enable overseas trade

#### 6.2 Markets & Resources
- Markets boost gold income from all resources in radius
- Resource scarcity/abundance pricing
- Strategic resources gate tech/building prerequisites

#### 6.3 Economy Map Mode
- **[NEW]** Map mode showing gold flow, trade routes, resource distribution
- Heatmap: cells colored by economic output
- Files: `frontend/engine/map-modes.js`

---

### ⚫ Phase 7: Visual Polish & UX
> *Make it look AAA*

#### 7.1 Minimap
- **[NEW]** `frontend/engine/minimap.js`
  - Small Canvas2D in corner showing downscaled political/terrain map
  - Viewport rectangle showing current camera position
  - Click-to-navigate
- Files: `frontend/engine/minimap.js`, `frontend/index.html`, `frontend/styles.css`

#### 7.2 Frustum Culling
- Only upload hex instances visible within camera viewport
- Dramatic performance improvement on large maps
- Files: `frontend/engine/renderer.js`

#### 7.3 Particle System
- **[NEW]** `frontend/engine/particles.js`
  - GPU particle system for: fire (volcanic biome), magic sparkles (leylines), combat sparks, meteor trail
  - Particle billboard quads rendered in WebGL pass
- Files: `frontend/engine/particles.js`, `frontend/engine/renderer.js`

#### 7.4 Ambient Animations
- Water hexes: subtle wave animation (vertex shader offset)
- Magic forest: pulsing glow
- Volcanic: flickering red/orange
- Snow: falling particles
- Files: `frontend/engine/shaders.js`

#### 7.5 Improved Hex Shading
- Add subtle hex edge darkening for depth
- Smooth color blending between biome transitions
- Height-based shadow gradient (pseudo-3D)
- Files: `frontend/engine/shaders.js`

#### 7.6 Nation Banners
- Render nation name + icon at capital cells
- Always visible, scales with zoom
- Files: `frontend/engine/overlay.js`

---

### ⚪ Phase 8: Audio & Sound Design
> *Immersive soundscape*

#### 8.1 Audio Engine
- **[NEW]** `frontend/engine/audio.js`
  - Web Audio API based
  - Ambient soundtrack (procedural or looping tracks)
  - Dynamic music layers: peaceful (no wars) → tense (wars active) → epic (massive battles)

#### 8.2 Event-Driven SFX
- War drums when combat starts
- Chimes when tech/magic is unlocked
- Thunder crack for meteor strikes
- Crowd cheer when nation is spawned
- Rebellion trumpet
- Files: `frontend/engine/audio.js`, `frontend/main.js`

---

### 🔶 Phase 9: Advanced Simulation
> *Dwarf Fortress depth*

#### 9.1 Natural Disasters
- Earthquakes: damage buildings, shift biomes
- Volcanic eruptions: spread VOLCANIC biome, destroy everything
- Plagues: population-killing wave that spreads between trade-connected cities
- Droughts: temporarily reduce fertility
- All triggered randomly or by god tools

#### 9.2 Heroes & Legends
- **[NEW]** `src/simulation/heroes.rs`
  - Named hero entities that spawn from large nations
  - Heroes lead armies (combat bonus), explore (discover resources), or govern (stability bonus)
  - Death of a hero = event + instability

#### 9.3 Seasons & Climate
- 4-season cycle (every N ticks)
- Winter: reduced growth, increased movement cost in cold biomes
- Summer: increased growth, drought risk in dry biomes
- Affects warfare (winter campaigns have attrition)

#### 9.4 Population Migration
- Population drifts from overcrowded/low-supply cells to nearby empty/underpopulated cells
- Refugees flee from war zones to allied territory
- Immigration to prosperous nations

---

## Priority Execution Order

| Order | Phase | Effort | Impact |
|-------|-------|--------|--------|
| **1** | 1: Foundation Fix | ~2 hours | 🟢 Fixes broken features |
| **2** | 2: Identity & God Tools | ~4 hours | 🟢 Makes game playable |
| **3** | 3: Real Warfare | ~6 hours | 🔴 Core gameplay loop |
| **4** | 7: Visual Polish | ~4 hours | 🟡 AAA feel |
| **5** | 4: Diplomacy | ~4 hours | 🟡 Strategic depth |
| **6** | 5: Culture & Religion | ~3 hours | 🟡 Simulation depth |
| **7** | 8: Audio | ~2 hours | 🟢 Immersion |
| **8** | 6: Trade | ~3 hours | 🟡 Economic gameplay |
| **9** | 9: Advanced Sim | ~8 hours | 🔵 Endgame content |

---

## Tech Stack Summary

| Component | Technology |
|-----------|-----------|
| Simulation Core | Rust (SoA ECS, 65k+ cells, ~200μs/tick) |
| FFI Bridge | `koffi` (Node.js ↔ Rust DLL) |
| Transport | WebSocket (ws://localhost:9800) |
| Rendering | WebGL 2.0 (instanced draw, MRT, post-process) |
| Overlay | Canvas 2D (icons, text, UI elements) |
| UI Framework | Vanilla HTML/CSS (glassmorphism, Inter font) |
| Audio | Web Audio API (planned) |
| World Gen | FBM Noise (Simplex, 6 octaves) |

---

## File Structure (Target)

```
Fantasy Map Simulator/
├── src/                          # Rust Backend
│   ├── lib.rs                    # SimulationCore entry
│   ├── api/
│   │   ├── ffi.rs                # C-ABI exports
│   │   └── events.rs             # Event emission
│   ├── core/
│   │   ├── constants.rs          # All game constants
│   │   ├── ecs.rs                # SoA data stores
│   │   ├── scheduler.rs          # 9-phase tick loop
│   │   └── spatial.rs            # Sleeping cell optimization
│   ├── simulation/
│   │   ├── demographics.rs       # Population growth
│   │   ├── construction.rs       # AI building
│   │   ├── logistics.rs          # Supply chains
│   │   ├── tech_magic.rs         # Tech/Magic DAG
│   │   ├── warfare.rs            # Expansion + Combat
│   │   ├── army.rs               # [NEW] Army entities
│   │   ├── stability.rs          # Revolt + Culture
│   │   ├── diplomacy.rs          # [NEW] Relations
│   │   ├── trade.rs              # [NEW] Trade routes
│   │   ├── religion.rs           # [NEW] Religion system
│   │   └── heroes.rs             # [NEW] Hero entities
│   ├── ai/
│   │   ├── strategy.rs           # Utility AI
│   │   └── mod.rs
│   └── world/
│       ├── worldgen.rs           # Terrain generation
│       ├── names.rs              # [NEW] Name generator
│       ├── hex.rs                # Hex math
│       └── pathfinding.rs        # BFS/Dijkstra
├── frontend/                     # Browser Client
│   ├── index.html
│   ├── main.js                   # Game loop + WS
│   ├── styles.css                # Glassmorphism UI
│   ├── bridge.js                 # Koffi FFI bridge
│   ├── engine/
│   │   ├── renderer.js           # WebGL2 hex renderer
│   │   ├── overlay.js            # Canvas2D overlay
│   │   ├── shaders.js            # GLSL shaders
│   │   ├── hex-geometry.js       # Hex math
│   │   ├── map-modes.js          # Color mapping
│   │   ├── effects.js            # Shake + Flash
│   │   ├── minimap.js            # [NEW] Minimap
│   │   ├── particles.js          # [NEW] GPU particles
│   │   └── audio.js              # [NEW] Sound engine
│   ├── assets/                   # Icons, sprites, audio
│   └── ui/                       # Complex UI components
└── Cargo.toml
```
