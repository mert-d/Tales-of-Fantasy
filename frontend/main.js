import { Renderer } from './engine/renderer.js';
import { OverlayRenderer } from './engine/overlay.js';
import { Minimap } from './engine/minimap.js';
import { AudioEngine } from './engine/audio.js';
import { getCellColor, MapMode, BIOME_NAMES, RELIGION_NAMES } from './engine/map-modes.js';
import { pixelToOffset, offsetToPixel } from './engine/hex-geometry.js';

const audioEngine = new AudioEngine();

// --- State ---
const state = {
    ws: null,
    renderer: null,
    connected: false,
    playing: false,
    tickSpeed: 1, // multiplier
    currentMode: MapMode.TERRAIN,
    lastTickTime: performance.now(),
    framesSinceLastPoll: 0,
    nationNames: {},
    nationRaces: {},
    
    // Diplomacy State
    diplomacy: {
        nations: [],
        relations: [], // 64x64 flat
        scores: [] // 64x64 flat
    },
    selectedNationId: -1,
    
    // Cached buffers from Backend
    buffers: {
        biome: null,
        owner: null,
        elevation: null,
        population: null,
        supply: null,
        flags: null
    },
    
    // UI selection
    hoveredCellId: -1,
    activeGodTool: null,
    
    // Canvas 2D Overlay
    overlay: null,
    
    // Minimap
    minimap: null,
    
    // Phase 9: Season & Heroes
    currentSeason: 'Spring',
    currentSeasonId: 0,
    heroes: []
};

// --- Networking ---
function connect() {
    state.ws = new WebSocket('ws://localhost:9800');
    state.ws.binaryType = 'arraybuffer';
    
    let pendingBinaryName = null;
    
    state.ws.onopen = () => {
        console.log('Connected to simulation bridge.');
        state.connected = true;
        // Request a new 256x256 simulation
        sendCommand({ type: 'create', scale: 1, seed: Date.now() });
    };
    
    state.ws.onmessage = (event) => {
        if (typeof event.data === 'string') {
            const msg = JSON.parse(event.data);
            handleJsonMessage(msg);
            
            // If it's a header for a binary payload coming next
            if (msg.type === 'buffer_header') {
                pendingBinaryName = msg.name;
            }
        } else if (event.data instanceof ArrayBuffer) {
            if (pendingBinaryName) {
                handleBinaryBuffer(pendingBinaryName, event.data);
                pendingBinaryName = null;
            } else {
                console.warn('Received unexpected binary data.');
            }
        }
    };
    
    state.ws.onclose = () => {
        console.warn('Disconnected from simulation bridge.');
        state.connected = false;
        setTimeout(connect, 2000); // Reconnect loop
    };
}

function sendCommand(cmd) {
    if (state.connected) {
        state.ws.send(JSON.stringify(cmd));
    }
}

function handleJsonMessage(msg) {
    switch (msg.type) {
        case 'created':
            console.log(`Simulation established: ${msg.width}x${msg.height}`);
            state.mapWidth = msg.width;
            state.mapHeight = msg.height;
            // Initialize renderer memory now that we know the size
            state.renderer.allocateMap(msg.width, msg.height, msg.count);
            // Request the non-changing terrain buffers once
            sendCommand({ type: 'get_buffer', bufferName: 'biome' });
            sendCommand({ type: 'get_buffer', bufferName: 'elevation' });
            sendCommand({ type: 'get_buffer', bufferName: 'resources' });
            // And dynamic buffers
            sendCommand({ type: 'get_all_dynamic_buffers' });
            break;
            
        case 'tick_done':
            state.tickPending = false;
            // The backend has processed our ticks, request new dynamic data
            sendCommand({ type: 'get_all_dynamic_buffers' });
            sendCommand({ type: 'get_army_data' });
            sendCommand({ type: 'get_hero_data' });
            sendCommand({ type: 'get_season' });
            break;
            
        case 'army_data':
            if (state.overlay) {
                state.overlay.updateArmies(msg.armies);
            }
            break;
            
        case 'diplomacy_data':
            state.diplomacy.nations = msg.nations;
            state.diplomacy.relations = msg.relations;
            state.diplomacy.scores = msg.relationScores;
            updateLeaderboardFallback();
            updateDiplomacyPanel();
            if (state.overlay) {
                state.overlay.updateCapitals(state);
            }
            break;
            
        case 'nation_spawned':
            console.log(`Nation spawn success! ID: ${msg.id} at Cell ${msg.cellId} Name: ${msg.name}`);
            state.nationNames[msg.id] = msg.name;
            state.nationRaces[msg.id] = msg.race_id;
            updateLeaderboardFallback(); // Force UI update
            sendCommand({ type: 'get_all_dynamic_buffers' }); // Force GPU update immediately
            audioEngine.playSound('nation_spawned');
            break;
        case 'sim_event':
            audioEngine.playSound(msg.event_type);
            handleSimEvent(msg.event_type, msg.payload);
            break;
            
        case 'hero_data':
            state.heroes = msg.heroes || [];
            if (state.overlay) {
                state.overlay.updateHeroes(state.heroes);
            }
            break;
            
        case 'season_data':
            state.currentSeason = msg.seasonName;
            state.currentSeasonId = msg.season;
            updateSeasonIndicator();
            break;
    }
}

function showNotification(type, payload) {
    const container = document.getElementById('notification-container');
    if (!container) return;
    
    // Convert payload to readable string
    let details = '';
    for (const key in payload) {
        details += `${key}: ${payload[key]}<br/>`;
    }
    
    const notif = document.createElement('div');
    notif.className = 'toast-notification';
    notif.innerHTML = `<strong>${type.toUpperCase()}</strong><br/>${details}`;
    
    container.appendChild(notif);
    
    // Limit to 5 notifications
    while (container.children.length > 5) {
        container.removeChild(container.firstChild);
    }
    
    // Auto-remove
    setTimeout(() => {
        notif.style.opacity = '0';
        setTimeout(() => notif.remove(), 500);
    }, 4000);
}

function handleBinaryBuffer(name, arrayBuffer) {
    try {
        switch (name) {
            case 'biome':
                state.buffers[name] = new Uint8Array(arrayBuffer);
                if (state.minimap) {
                    state.minimap.initTerrainLayer(state.buffers.biome, state.mapWidth, state.mapHeight);
                }
                break;
            case 'flags':
            case 'religion':
            case 'drought':
                state.buffers[name] = new Uint8Array(arrayBuffer);
                break;
            case 'owner':
                state.buffers[name] = new Int16Array(arrayBuffer);
                break;
            case 'resources':
                state.buffers[name] = new Uint16Array(arrayBuffer);
                break;
            case 'buildings':
                state.buffers[name] = new Uint32Array(arrayBuffer);
                break;
            case 'supply':
            case 'elevation':
            case 'goldOutput':
                state.buffers[name] = new Float32Array(arrayBuffer);
                break;
            case 'population':
                if (state.buffers.population) {
                    if (!state.buffers.prevPopulation) {
                        state.buffers.prevPopulation = new Float64Array(state.buffers.population);
                    } else {
                        state.buffers.prevPopulation.set(state.buffers.population);
                    }
                }
                state.buffers[name] = new Float64Array(arrayBuffer);
                
                // Spawn floating texts for significant changes
                if (state.buffers.prevPopulation && state.overlay && state.renderer) {
                    for (let i = 0; i < state.buffers.population.length; i++) {
                        const diff = state.buffers.population[i] - state.buffers.prevPopulation[i];
                        if (Math.abs(diff) > 50.0 && Math.random() < 0.25) { // Only show major changes, 25% chance to avoid spam
                            const col = i % state.renderer.mapWidth;
                            const row = Math.floor(i / state.renderer.mapWidth);
                            const pos = offsetToPixel(col, row);
                            
                            // Check if roughly on screen before spawning
                            const cam = state.renderer.camera;
                            const dist = Math.sqrt((pos.x - cam.x)**2 + (pos.y - cam.y)**2);
                            if (dist < 1500 / cam.zoom) {
                                const text = diff > 0 ? `+${Math.floor(diff)}` : `${Math.floor(diff)}`;
                                const color = diff > 0 ? '#4CAF50' : '#F44336';
                                state.overlay.addFloatingText(pos.x, pos.y, text, color);
                            }
                        }
                    }
                }
                break;
        }
    } catch (e) {
        console.error(`Failed to map binary buffer: ${name}`, e);
    }
}

// --- Rendering Loop ---
let lastFrameTime = performance.now();

function updateColorsAndLerp(dt) {
    if (!state.renderer || state.renderer.cellCount === 0) return;
    if (!state.buffers.biome) return; // Wait until initial data arrives
    
    const bounds = state.renderer.computeVisibleCells();
    let visibleIndex = 0;
    
    for (let row = bounds.minRow; row <= bounds.maxRow; row++) {
        for (let col = bounds.minCol; col <= bounds.maxCol; col++) {
            const i = row * state.renderer.mapWidth + col;
            
            // Current color in the buffer
            const currentColor = state.renderer.instanceColors.subarray(i*4, i*4+4);
            const targetColor = state.renderer.instanceTargetColors.subarray(i*4, i*4+4);
            
            // Calculate what the cell SHOULD look like right now based on MapMode
            const idealColor = getCellColor(state.currentMode, i, state.buffers);
            
            let lerpT = state.renderer.instanceLerps[i];
            
            // Check if the target color matches ideal (meaning it hasn't changed flag/owner)
            const targetMatches = (
                Math.abs(targetColor[0] - idealColor[0]) < 0.01 &&
                Math.abs(targetColor[1] - idealColor[1]) < 0.01 &&
                Math.abs(targetColor[2] - idealColor[2]) < 0.01
            );
            
            if (!targetMatches) {
                // A change occurred! (e.g. conquered or map mode switched)
                
                // If a previous lerp was ongoing, save the current interpolated state as starting point
                if (lerpT < 1.0 && lerpT > 0.0) {
                    currentColor[0] = currentColor[0] * (1-lerpT) + targetColor[0] * lerpT;
                    currentColor[1] = currentColor[1] * (1-lerpT) + targetColor[1] * lerpT;
                    currentColor[2] = currentColor[2] * (1-lerpT) + targetColor[2] * lerpT;
                } else if (lerpT >= 1.0) {
                    // Was idle, current is old target
                    currentColor[0] = targetColor[0];
                    currentColor[1] = targetColor[1];
                    currentColor[2] = targetColor[2];
                }
                
                // Set new target
                targetColor[0] = idealColor[0];
                targetColor[1] = idealColor[1];
                targetColor[2] = idealColor[2];
                targetColor[3] = 1.0;
                
                // Reset lerp
                state.renderer.instanceLerps[i] = 0.0;
                
                // If fast forwarding, skip lerp to prevent falling behind
                if (state.tickSpeed >= 5) {
                    currentColor[0] = idealColor[0];
                    currentColor[1] = idealColor[1];
                    currentColor[2] = idealColor[2];
                    state.renderer.instanceLerps[i] = 1.0;
                }
            } else {
                // Target matches. Are we still lerping?
                if (lerpT < 1.0) {
                    // Advance lerp timer (0.5 second transition normally, faster if tickSpeed > 1)
                    const duration = state.tickSpeed > 1 ? 0.2 : 0.5;
                    state.renderer.instanceLerps[i] = Math.min(1.0, lerpT + dt / duration);
                }
            }
            
            // Copy owner ID for border shader
            state.renderer.instanceOwnerIds[i] = state.buffers.owner[i];
            
            // Copy biome and elevation for hex shading and ambient effects
            const biome = state.buffers.biome[i];
            state.renderer.instanceBiomeIds[i] = biome;
            if (state.buffers.elevation) {
                state.renderer.instanceElevations[i] = state.buffers.elevation[i];
            }
            
            // Periodically spawn ambient particles for visible cells
            if (state.renderer && state.renderer.particleSystem) {
                // Chance to spawn depends on dt (e.g., 0.1 spawns per second per visible biome cell)
                if (Math.random() < dt * 0.1) {
                    const px = state.renderer.instanceOffsets[i * 2 + 0];
                    const py = state.renderer.instanceOffsets[i * 2 + 1];
                    
                    if (biome === 13) { // Volcanic
                        state.renderer.particleSystem.spawnFire(px, py);
                    } else if (biome === 14) { // Magic Forest
                        state.renderer.particleSystem.spawnMagic(px, py);
                    } else if (biome === 10) { // Snow
                        state.renderer.particleSystem.spawnSnow(px, py - 12);
                    }
                }
            }
            
            // Pack into visible arrays for compacted GPU upload
            state.renderer.visibleOffsets[visibleIndex * 2 + 0] = state.renderer.instanceOffsets[i * 2 + 0];
            state.renderer.visibleOffsets[visibleIndex * 2 + 1] = state.renderer.instanceOffsets[i * 2 + 1];
            
            state.renderer.visibleColors[visibleIndex * 4 + 0] = currentColor[0];
            state.renderer.visibleColors[visibleIndex * 4 + 1] = currentColor[1];
            state.renderer.visibleColors[visibleIndex * 4 + 2] = currentColor[2];
            state.renderer.visibleColors[visibleIndex * 4 + 3] = currentColor[3];
            
            state.renderer.visibleTargetColors[visibleIndex * 4 + 0] = targetColor[0];
            state.renderer.visibleTargetColors[visibleIndex * 4 + 1] = targetColor[1];
            state.renderer.visibleTargetColors[visibleIndex * 4 + 2] = targetColor[2];
            state.renderer.visibleTargetColors[visibleIndex * 4 + 3] = targetColor[3];
            
            state.renderer.visibleLerps[visibleIndex] = state.renderer.instanceLerps[i];
            state.renderer.visibleOwnerIds[visibleIndex] = state.renderer.instanceOwnerIds[i];
            state.renderer.visibleBiomeIds[visibleIndex] = state.renderer.instanceBiomeIds[i];
            state.renderer.visibleElevations[visibleIndex] = state.renderer.instanceElevations[i];
            
            visibleIndex++;
        }
    }
    
    // Upload COMPACTED tracking arrays back to GPU
    state.renderer.uploadVisibleData(visibleIndex);
}

function renderFrame(timestamp) {
    const dt = (timestamp - lastFrameTime) / 1000.0;
    lastFrameTime = timestamp;
    
    // 1. Tick Simulation if playing
    if (state.playing && state.connected && !state.tickPending && (timestamp - state.lastTickTime >= 100)) {
        state.tickPending = true;
        // Request ticks based on currently selected speed
        sendCommand({ type: 'tick', amount: state.tickSpeed });
        state.lastTickTime = timestamp;
        
        // Update UI tick counter
        const counter = document.getElementById('tick-counter');
        if (counter) {
            // Extract number, increment by speed (rough visual approx, actual tick is backend tracked)
            let current = parseInt(counter.innerText.replace('Tick: ', ''));
            counter.innerText = `Tick: ${current + state.tickSpeed}`;
        }
    }
    
    // 2. Perform color computations and GPU uploads
    if (state.buffers.owner) { // Ensure dynamic buffers have arrived
        updateColorsAndLerp(dt);
    }
    
    // 3. Draw WebGL Quad Instancing
    if (state.renderer) {
        state.renderer.render(dt);
    }
    
    // 3.5. Draw 2D Assets and Effects
    if (state.overlay && state.renderer) {
        state.overlay.render(dt, state, state.renderer.camera);
    }
    
    // 3.6 Draw Minimap
    if (state.minimap && state.renderer) {
        state.minimap.render(state.buffers, state.renderer.camera);
    }
    
    // 4. Update UI Hover Tooltip
    updateTooltipUI();
    
    // 5. Occasionally update Leaderboard and Diplomacy (every 30 frames)
    if (state.framesSinceLastPoll > 30) {
        sendCommand({ type: 'get_diplomacy_data' }); // Backend will respond and trigger leaderboard rebuild
        state.framesSinceLastPoll = 0;
    } else {
        state.framesSinceLastPoll++;
    }
    
    // 6. Update Music Layer (throttled)
    if (state.framesSinceLastPoll === 0 && audioEngine.initialized) {
        updateMusicLayer();
    }
    
    requestAnimationFrame(renderFrame);
}


// --- UI Helpers ---

function updateTooltipUI() {
    const tt = document.getElementById('tooltip');
    
    if (state.hoveredCellId === -1 || !state.buffers.biome) {
        tt.classList.remove('visible');
        return;
    }
    
    const i = state.hoveredCellId;
    tt.classList.add('visible');
    
    // Update data
    const biomeId = state.buffers.biome[i];
    let biomeStr = BIOME_NAMES[biomeId] || `Biome ${biomeId}`;
    
    if (state.buffers.buildings) {
        const b = state.buffers.buildings[i];
        const names = [];
        if (b & (1<<0)) names.push("Farm");
        if (b & (1<<1)) names.push("Fortress");
        if (b & (1<<2)) names.push("Mage Tower");
        if (b & (1<<3)) names.push("Market");
        if (b & (1<<4)) names.push("Barracks");
        if (b & (1<<5)) names.push("Temple");
        if (b & (1<<6)) names.push("Mine");
        if (b & (1<<7)) names.push("Lumber Mill");
        if (b & (1<<8)) names.push("Academy");
        if (b & (1<<9)) names.push("Harbor");
        if (names.length > 0) biomeStr += " (" + names.join(", ") + ")";
    }
    
    if (state.buffers.resources) {
        const r = state.buffers.resources[i];
        const res = [];
        if (r & (1<<0)) res.push("⛏️ Iron");
        if (r & (1<<1)) res.push("💰 Gold");
        if (r & (1<<2)) res.push("💎 Gems");
        if (r & (1<<3)) res.push("✨ Leyline");
        if (r & (1<<4)) res.push("🌾 Fertile Soil");
        if (r & (1<<5)) res.push("🪨 Stone");
        if (r & (1<<6)) res.push("🪵 Wood");
        if (r & (1<<7)) res.push("⚪ Mithril");
        if (r & (1<<8)) res.push("🦴 Dragonbone");
        if (r & (1<<9)) res.push("🔮 Mana Crystal");
        if (r & (1<<10)) res.push("⚔️ Steel");
        
        if (res.length > 0) biomeStr += "<br/>Resources: " + res.join(", ");
    }

    document.getElementById('tt-biome').innerHTML = biomeStr;
    
    const ownerInfo = document.getElementById('tt-owner');
    if (state.buffers.owner) {
        const o = state.buffers.owner[i];
        if (o === -1) {
            ownerInfo.innerText = 'Unclaimed';
        } else {
            const name = state.nationNames[o] || `Nation ${o}`;
            ownerInfo.innerText = name;
        }
    }

    // Phase 5: Culture & Religion
    const popInfo = document.getElementById('tt-pop');
    if (state.buffers.population) {
        let popText = Math.floor(state.buffers.population[i]).toLocaleString();
        
        const cultureId = state.buffers.culture ? state.buffers.culture[i] : -1;
        const religionId = state.buffers.religion ? state.buffers.religion[i] : 0;
        
        const cultureName = cultureId === -1 ? 'None' : (state.nationNames[cultureId] || `Culture ${cultureId}`);
        const religionName = RELIGION_NAMES[religionId] || 'None';
        
        popText += ` | Culture: ${cultureName} | Religion: ${religionName}`;
        popInfo.innerText = popText;
    }
    
    if (state.buffers.supply) {
        document.getElementById('tt-supply').innerText = Math.floor(state.buffers.supply[i] * 100) + '%';
    }
    if (state.buffers.garrison) {
        document.getElementById('tt-garrison').innerText = Math.floor(state.buffers.garrison[i]).toLocaleString();
    }
    if (state.buffers.flags) {
        const f = state.buffers.flags[i];
        document.getElementById('tt-flags').innerText = f === 1 ? 'ACTIVE' : (f === 8 ? 'SLEEP' : f);
    }

    // Gold output for Economy mode
    if (state.currentMode === MapMode.ECONOMY && state.buffers.goldOutput) {
        const gold = state.buffers.goldOutput[i].toFixed(1);
        const goldEl = document.getElementById('tt-gold');
        if (goldEl) {
            goldEl.textContent = gold;
            goldEl.parentElement.classList.remove('hidden');
        }
    } else {
        const goldEl = document.getElementById('tt-gold');
        if (goldEl) goldEl.parentElement.classList.add('hidden');
    }

    // Phase 9: Drought indicator
    if (state.buffers.drought) {
        const droughtVal = state.buffers.drought[i];
        const droughtEl = document.getElementById('tt-drought');
        if (droughtEl) {
            if (droughtVal > 0) {
                droughtEl.textContent = `${droughtVal} ticks`;
                droughtEl.parentElement.classList.remove('hidden');
            } else {
                droughtEl.parentElement.classList.add('hidden');
            }
        }
    }

    // Phase 9: Heroes at this cell
    if (state.heroes && state.heroes.length > 0) {
        const heroRoles = ['⚔️ Commander', '🧭 Explorer', '👑 Governor'];
        const cellHeroes = state.heroes.filter(h => h.cellId === i);
        const heroEl = document.getElementById('tt-heroes');
        if (heroEl) {
            if (cellHeroes.length > 0) {
                heroEl.textContent = cellHeroes.map(h => heroRoles[h.role] || 'Hero').join(', ');
                heroEl.parentElement.classList.remove('hidden');
            } else {
                heroEl.parentElement.classList.add('hidden');
            }
        }
    }
}

// Phase 9: Handle simulation events with enhanced notifications
function handleSimEvent(eventType, payload) {
    if (eventType === 'building_constructed') return; // Too spammy
    
    // Screen shake for disasters
    if (state.renderer) {
        if (eventType === 'earthquake') {
            state.renderer.effects.triggerShake(20.0);
        } else if (eventType === 'eruption') {
            state.renderer.effects.triggerShake(30.0);
            state.renderer.effects.triggerFlash();
        }
    }
    
    console.log(`Event [${eventType}]`, payload);
    showNotification(eventType, payload);
}

// Phase 9: Update season indicator in the top bar
function updateSeasonIndicator() {
    const seasonIcons = { Spring: '🌸', Summer: '☀️', Autumn: '🍂', Winter: '❄️' };
    const el = document.getElementById('season-indicator');
    if (el) {
        el.textContent = `${seasonIcons[state.currentSeason] || ''} ${state.currentSeason}`;
    }
}

// Temporary leaderboard scanner until backend API exposes GetNations cleanly
function updateLeaderboardFallback() {
    if (!state.buffers.owner || !state.buffers.population) return;
    
    const container = document.getElementById('leaderboard-content');
    if (!container) return;
    
    // Aggregate populations manually for now
    let nationStats = {};
    for (let i = 0; i < state.renderer.cellCount; i++) {
        const o = state.buffers.owner[i];
        if (o !== -1) {
            if (!nationStats[o]) nationStats[o] = { cells: 0, pop: 0, id: o };
            nationStats[o].cells++;
            nationStats[o].pop += state.buffers.population[i];
        }
    }
    
    // Sort array
    let sorted = Object.values(nationStats).sort((a,b) => b.pop - a.pop);
    
    container.innerHTML = '';
    if (sorted.length === 0) {
        container.innerHTML = '<div class="nation-row empty">No nations active.</div>';
        return;
    }
    
    sorted.slice(0, 10).forEach(n => { // Top 10
        const row = document.createElement('div');
        row.className = 'nation-row';
        
        let borderStyle = '';
        if (state.selectedNationId !== -1 && state.selectedNationId !== n.id && state.diplomacy.relations) {
            const rel = state.diplomacy.relations[state.selectedNationId * 64 + n.id];
            if (rel === -1) { // DIPLO_WAR
                borderStyle = 'border-left: 4px solid #F44336;';
            } else if (rel === 1) { // DIPLO_ALLY
                borderStyle = 'border-left: 4px solid #4CAF50;';
            } else if (rel === 2) { // DIPLO_NON_AGGRESSION
                borderStyle = 'border-left: 4px solid #2196F3;';
            }
        }
        
        if (state.selectedNationId === n.id) {
            row.classList.add('selected');
        }
        
        const name = state.nationNames[n.id] || `Nation ${n.id}`;
        
        row.innerHTML = `
            <div class="nation-color-indicator" style="background-color: hsl(${n.id * 50}, 70%, 50%)"></div>
            <div class="nation-details" style="${borderStyle}">
                <div class="nation-name">${name}</div>
                <div class="nation-stats">
                    <span title="Cells">⬡ ${n.cells}</span>
                    <span title="Population">🧑 ${Math.floor(n.pop).toLocaleString()}</span>
                </div>
            </div>
        `;
        
        row.addEventListener('click', () => {
            if (state.selectedNationId === n.id) {
                state.selectedNationId = -1; // Deselect
                document.getElementById('diplomacy-panel').classList.add('hidden');
            } else {
                state.selectedNationId = n.id;
            }
            updateLeaderboardFallback();
            updateDiplomacyPanel();
        });
        
        container.appendChild(row);
    });
}

function updateDiplomacyPanel() {
    const panel = document.getElementById('diplomacy-panel');
    
    // Find the player's primary nation (for relative stats). 
    // In a fully developed game this would be the actual player ID.
    // Let's assume the first spawned nation (id = 0) or the first in the active list is the "player" or reference.
    // Better yet: we just show stats relative to the biggest nation if none selected, or hide it.
    let referenceId = 0; 
    let activeIds = state.diplomacy.nations.map(n => n.id);
    if (!activeIds.includes(referenceId) && activeIds.length > 0) {
        referenceId = activeIds[0];
    }
    
    if (state.selectedNationId === -1 || !activeIds.includes(state.selectedNationId)) {
        panel.classList.add('hidden');
        return;
    }
    
    // If we select our own reference nation, maybe compare it to total world?
    // Let's compare selected against the reference (if they are different).
    // If they clicked the reference nation itself, compare to the next biggest.
    if (state.selectedNationId === referenceId && activeIds.length > 1) {
        referenceId = activeIds[1] !== state.selectedNationId ? activeIds[1] : activeIds[2] || activeIds[0];
    }
    
    if (state.selectedNationId === referenceId) {
        panel.classList.add('hidden'); // Only one nation active
        return;
    }
    
    panel.classList.remove('hidden');
    
    const us = state.selectedNationId; // We are inspecting this one
    const them = referenceId;          // Compared to this one
    
    const name = state.nationNames[us] || `Nation ${us}`;
    document.getElementById('diplo-nation-name').innerText = name;
    
    const rel = state.diplomacy.relations[us * 64 + them];
    const score = state.diplomacy.scores[us * 64 + them];
    
    const statusEl = document.getElementById('diplo-status');
    statusEl.className = 'diplo-badge';
    if (rel === -1) {
        statusEl.innerText = 'At War';
        statusEl.classList.add('bg-war');
    } else if (rel === 1) {
        statusEl.innerText = 'Allied';
        statusEl.classList.add('bg-ally');
    } else if (rel === 2) {
        statusEl.innerText = 'Non-Aggression';
        statusEl.classList.add('bg-nap');
    } else {
        statusEl.innerText = 'Neutral';
        statusEl.classList.add('bg-neutral');
    }
    
    document.getElementById('diplo-score').innerText = score ? score.toFixed(1) : '0.0';
    
    // Power Comparison
    let usData = state.diplomacy.nations.find(n => n.id === us);
    let themData = state.diplomacy.nations.find(n => n.id === them);
    
    if (usData && themData) {
        const usPower = usData.population + (usData.garrison * 10);
        const themPower = themData.population + (themData.garrison * 10);
        const total = usPower + themPower;
        
        let p1 = 50; let p2 = 50;
        if (total > 0) {
            p1 = (usPower / total) * 100;
            p2 = 100 - p1;
        }
        document.getElementById('diplo-power-us').style.width = p1 + '%';
        document.getElementById('diplo-power-them').style.width = p2 + '%';
    }
}

function updateMusicLayer() {
    if (!state.diplomacy.relations) return;
    
    let warCount = 0;
    
    // Count active wars in the 1D relations array
    const n = state.diplomacy.nations.length;
    for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
            const a = state.diplomacy.nations[i].id;
            const b = state.diplomacy.nations[j].id;
            // relations array is 64x64 flat indexed
            if (state.diplomacy.relations[a * 64 + b] === -1) { 
                warCount++;
            }
        }
    }
    
    let targetLayer = 0;
    if (warCount >= 3) targetLayer = 2; // Epic
    else if (warCount >= 1) targetLayer = 1; // Tense
    
    audioEngine.setMusicLayer(targetLayer);
}


// --- UI Event Listeners ---
function bindUI() {
    // Map Modes
    document.querySelectorAll('.mode-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.currentMode = parseInt(btn.dataset.mode);
            // Force immediate reset of lerps
            if (state.renderer) {
                state.renderer.instanceLerps.fill(1.0); 
            }
        });
    });
    
    document.getElementById('btn-close-diplo').addEventListener('click', () => {
        state.selectedNationId = -1;
        document.getElementById('diplomacy-panel').classList.add('hidden');
        updateLeaderboardFallback();
    });
    
    // Time Controls
    document.getElementById('btn-pause').addEventListener('click', (e) => {
        state.playing = false;
        document.querySelectorAll('.time-btn').forEach(b => b.classList.remove('active'));
        e.currentTarget.classList.add('active');
    });
    
    document.getElementById('btn-play').addEventListener('click', (e) => {
        audioEngine.init();
        state.playing = true;
        state.tickSpeed = 1;
        document.querySelectorAll('.time-btn').forEach(b => b.classList.remove('active'));
        e.currentTarget.classList.add('active');
    });
    
    document.getElementById('btn-speed2').addEventListener('click', (e) => {
        state.playing = true;
        state.tickSpeed = 2;
        document.querySelectorAll('.time-btn').forEach(b => b.classList.remove('active'));
        e.currentTarget.classList.add('active');
    });
    
    document.getElementById('btn-speed5').addEventListener('click', (e) => {
        state.playing = true;
        state.tickSpeed = 5;
        document.querySelectorAll('.time-btn').forEach(b => b.classList.remove('active'));
        e.currentTarget.classList.add('active');
    });
    
    // God Tools
    document.querySelectorAll('.tool-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            // Toggle off if already active
            if (btn.classList.contains('active')) {
                btn.classList.remove('active');
                state.activeGodTool = null;
                return;
            }
            
            document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active'); 
            state.activeGodTool = btn.dataset.tool;
        });
    });

    // Audio Controls
    document.getElementById('btn-mute').addEventListener('click', () => {
        audioEngine.init();
        audioEngine.toggleMute();
        const icon = document.getElementById('btn-mute');
        icon.textContent = audioEngine.muted ? '🔇' : '🔊';
    });
    
    document.getElementById('slider-sfx').addEventListener('input', (e) => {
        audioEngine.setSfxVolume(parseFloat(e.target.value) / 100);
    });
    
    document.getElementById('slider-music').addEventListener('input', (e) => {
        audioEngine.setMusicVolume(parseFloat(e.target.value) / 100);
    });
    
    // Mouse Interaction on Canvas
    function setupMouse() {
        let isDragging = false;
        let lastMouseX = 0, lastMouseY = 0;
        
        window.addEventListener('mousedown', (e) => {
            if (e.target.tagName !== 'CANVAS') return; // clicked UI
            
            audioEngine.init(); // Ensure audio plays on first canvas click
            
            if (e.button === 1 || e.button === 2) {
                isDragging = true;
                lastMouseX = e.clientX;
                lastMouseY = e.clientY;
            }
            
            if (e.button === 0 && state.activeGodTool) {
                // Execute Tool!
                executeTargetTool(e.clientX, e.clientY);
            }
        });
        
        window.addEventListener('mousemove', (e) => {
            if (e.target.tagName !== 'CANVAS') return;
            
            if (isDragging) {
                const dx = e.clientX - lastMouseX;
                const dy = e.clientY - lastMouseY;
                
                state.renderer.camera.targetX -= (dx / state.renderer.camera.zoom);
                state.renderer.camera.targetY -= (dy / state.renderer.camera.zoom);
                
                lastMouseX = e.clientX;
                lastMouseY = e.clientY;
            } else {
                updateHover(e.clientX, e.clientY);
            }
        });
        
        window.addEventListener('mouseup', () => isDragging = false);
        window.addEventListener('contextmenu', e => e.preventDefault());
        
        window.addEventListener('wheel', (e) => {
            if (e.target.tagName !== 'CANVAS') return;
            // Smooth zoom scroll
            const zoomAmount = e.deltaY * -0.001;
            let newZoom = state.renderer.camera.targetZoom * (1.0 + zoomAmount);
            newZoom = Math.max(state.renderer.camera.minZoom, Math.min(state.renderer.camera.maxZoom, newZoom));
            state.renderer.camera.targetZoom = newZoom;
        });
    }
    
    setupMouse();
}

function updateHover(sx, sy) {
    if (!state.renderer || state.renderer.cellCount === 0) return;
    
    const wPos = state.renderer.camera.screenToPixel(sx, sy);
    const offset = pixelToOffset(wPos.x, wPos.y);
    
    if (offset.col >= 0 && offset.col < state.renderer.mapWidth && 
        offset.row >= 0 && offset.row < (state.renderer.cellCount / state.renderer.mapWidth)) {
        
        const cellId = offset.row * state.renderer.mapWidth + offset.col;
        state.hoveredCellId = cellId;
    } else {
        state.hoveredCellId = -1;
    }
    
    // Position tooltip DOM element
    const tt = document.getElementById('tooltip');
    tt.style.left = sx + 'px';
    tt.style.top = sy + 'px';
}

function executeTargetTool(sx, sy) {
    if (!state.renderer || state.hoveredCellId === -1) return;
    
    const cellId = state.hoveredCellId;
    
    if (state.activeGodTool === 'spawn') {
        // Find a random inactive nation ID, or just tell backend
        // Backend handles finding empty slot
        const races = ['Humans', 'Elves', 'Dwarves', 'Orcs', 'Undead'];
        const randomRaceId = Math.floor(Math.random() * 5);
        
        console.log(`Sending command to spawn ${races[randomRaceId]} nation at cell ${cellId}`);
        sendCommand({
            type: 'spawn_nation',
            cellId: cellId,
            raceId: randomRaceId,
            name: '' 
        });
        
        // Deselect tool
        state.activeGodTool = null;
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
    } else if (state.activeGodTool === 'meteor') {
        console.log(`Meteor strike at cell ${cellId}!`);
        audioEngine.playSound('meteor_strike');
        // Visual effects
        if (state.renderer) {
            state.renderer.effects.triggerShake(30.0);
            state.renderer.effects.triggerFlash();
        }
        
        sendCommand({ type: 'meteor_strike', cellId: cellId, radius: 2 });
        sendCommand({ type: 'get_buffer', bufferName: 'biome' });
        
        // Deselect tool
        state.activeGodTool = null;
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
    } else if (state.activeGodTool === 'mountain') {
        console.log(`Raise mountain at cell ${cellId}!`);
        audioEngine.playSound('raise_mountain');
        if (state.renderer) {
            state.renderer.effects.triggerShake(15.0);
        }
        
        sendCommand({ type: 'raise_mountain', cellId: cellId, radius: 2 });
        sendCommand({ type: 'get_buffer', bufferName: 'biome' });
        sendCommand({ type: 'get_buffer', bufferName: 'elevation' });
        
        // Deselect tool
        state.activeGodTool = null;
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
    } else if (state.activeGodTool === 'plague') {
        audioEngine.playSound('plague');
        sendCommand({ type: 'plague', cellId: cellId, radius: 4 });
        state.activeGodTool = null;
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
    } else if (state.activeGodTool === 'famine') {
        audioEngine.playSound('famine');
        sendCommand({ type: 'famine', cellId: cellId, radius: 4 });
        state.activeGodTool = null;
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
    } else if (state.activeGodTool === 'bless') {
        audioEngine.playSound('bless');
        sendCommand({ type: 'bless', cellId: cellId, radius: 4 });
        state.activeGodTool = null;
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
    } else if (state.activeGodTool === 'terraform') {
        const select = document.getElementById('terraform-biome-select');
        const biomeId = parseInt(select.value);
        sendCommand({ type: 'terraform', cellId: cellId, biomeId: biomeId, radius: 2 });
        sendCommand({ type: 'get_buffer', bufferName: 'biome' });
        // Terraform acts like a brush, so we do NOT deselect the tool automatically
    } else if (state.activeGodTool === 'earthquake') {
        console.log(`Earthquake at cell ${cellId}!`);
        audioEngine.playSound('earthquake');
        if (state.renderer) {
            state.renderer.effects.triggerShake(25.0);
        }
        sendCommand({ type: 'trigger_earthquake', cellId: cellId, radius: 3 });
        state.activeGodTool = null;
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
    } else if (state.activeGodTool === 'eruption') {
        console.log(`Eruption at cell ${cellId}!`);
        audioEngine.playSound('eruption');
        if (state.renderer) {
            state.renderer.effects.triggerShake(35.0);
            state.renderer.effects.triggerFlash();
        }
        sendCommand({ type: 'trigger_eruption', cellId: cellId, radius: 4 });
        sendCommand({ type: 'get_buffer', bufferName: 'biome' });
        state.activeGodTool = null;
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
    }
}


// --- Main ---
window.onload = () => {
    try {
        state.renderer = new Renderer('gl-canvas');
        state.overlay = new OverlayRenderer('overlay-canvas');
        
        state.minimap = new Minimap('minimap-container');
        state.minimap.onNavigate = (x, y) => {
            if (state.renderer) {
                state.renderer.camera.targetX = x;
                state.renderer.camera.targetY = y;
            }
        };

        bindUI();
        connect();
        requestAnimationFrame(renderFrame);
    } catch (e) {
        document.getElementById('notification-container').innerText = e.message;
        console.error(e);
    }
};
