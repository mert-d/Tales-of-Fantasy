const koffi = require('koffi');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

// --- 1. Load the DLL ---
const dllPath = path.resolve(__dirname, '../target/release/fantasy_map_simulator.dll');

if (!fs.existsSync(dllPath)) {
    console.error(`ERROR: DLL not found at ${dllPath}`);
    console.error('Have you run `cargo build --release` in the Rust project?');
    process.exit(1);
}

const lib = koffi.load(dllPath);

// Define pointers
const SimulationCore = koffi.opaque('SimulationCore');
const SimulationCorePtr = koffi.pointer(SimulationCore);

// Define Callback Type
const EventCallback = koffi.proto('EventCallback', 'void', ['str', 'str']);

// Define the FFI interface matching src/api/ffi.rs
const sim_create = lib.func('sim_create', 'void*', ['int', 'uint64']);
const sim_destroy = lib.func('sim_destroy', 'void', ['void*']);
const sim_tick = lib.func('sim_tick', 'void', ['void*']);

const sim_get_map_width = lib.func('sim_get_map_width', 'int', ['void*']);
const sim_get_map_height = lib.func('sim_get_map_height', 'int', ['void*']);
const sim_get_cell_count = lib.func('sim_get_cell_count', 'size_t', ['void*']);

// Buffer getters
const sim_get_biome_buffer = lib.func('sim_get_biome_buffer', 'uint8*', ['void*']);
const sim_get_owner_buffer = lib.func('sim_get_owner_buffer', 'int16*', ['void*']);
const sim_get_culture_buffer = lib.func('sim_get_culture_buffer', 'int16*', ['void*']);
const sim_get_population_buffer = lib.func('sim_get_population_buffer', 'double*', ['void*']);
const sim_get_garrison_buffer = lib.func('sim_get_garrison_buffer', 'float*', ['void*']);
const sim_get_supply_buffer = lib.func('sim_get_supply_buffer', 'float*', ['void*']);
const sim_get_building_mask_buffer = lib.func('sim_get_building_mask_buffer', 'uint32*', ['void*']);
const sim_get_resource_mask_buffer = lib.func('sim_get_resource_mask_buffer', 'uint16*', ['void*']);
const sim_get_elevation_buffer = lib.func('sim_get_elevation_buffer', 'float*', ['void*']);
const sim_get_influence_buffer = lib.func('sim_get_influence_buffer', 'float*', ['void*']);
const sim_get_influence_owner_buffer = lib.func('sim_get_influence_owner_buffer', 'int16*', ['void*']);
const sim_get_flags_buffer = lib.func('sim_get_flags_buffer', 'uint8*', ['void*']);

// Army getters
const sim_get_army_count = lib.func('sim_get_army_count', 'size_t', ['void*']);
const sim_get_army_active_buffer = lib.func('sim_get_army_active_buffer', 'bool*', ['void*']);
const sim_get_army_owner_buffer = lib.func('sim_get_army_owner_buffer', 'int16*', ['void*']);
const sim_get_army_cell_buffer = lib.func('sim_get_army_cell_buffer', 'size_t*', ['void*']);
const sim_get_army_size_buffer = lib.func('sim_get_army_size_buffer', 'double*', ['void*']);
const sim_get_army_morale_buffer = lib.func('sim_get_army_morale_buffer', 'float*', ['void*']);

// Nation & Diplomacy getters
const sim_get_nation_active_buffer = lib.func('sim_get_nation_active_buffer', 'bool*', ['void*']);
const sim_get_nation_pop_buffer = lib.func('sim_get_nation_pop_buffer', 'double*', ['void*']);
const sim_get_nation_garrison_buffer = lib.func('sim_get_nation_garrison_buffer', 'double*', ['void*']);
const sim_get_relations_buffer = lib.func('sim_get_relations_buffer', 'int8*', ['void*']);
const sim_get_relation_scores_buffer = lib.func('sim_get_relation_scores_buffer', 'float*', ['void*']);
const sim_get_gold_output_buffer = lib.func('sim_get_gold_output_buffer', 'float*', ['void*']);
const sim_get_nation_gold_buffer = lib.func('sim_get_nation_gold_buffer', 'double*', ['void*']);
const sim_get_nation_trade_income_buffer = lib.func('sim_get_nation_trade_income_buffer', 'double*', ['void*']);
const sim_get_nation_gold_per_tick_buffer = lib.func('sim_get_nation_gold_per_tick_buffer', 'double*', ['void*']);

const sim_spawn_nation = lib.func('sim_spawn_nation', 'size_t', ['void*', 'size_t', 'uint8', 'str']);
const sim_meteor_strike = lib.func('sim_meteor_strike', 'void', ['void*', 'size_t', 'int']);
const sim_raise_mountain = lib.func('sim_raise_mountain', 'void', ['void*', 'size_t', 'int']);
const sim_plague = lib.func('sim_plague', 'void', ['void*', 'size_t', 'int']);
const sim_famine = lib.func('sim_famine', 'void', ['void*', 'size_t', 'int']);
const sim_bless = lib.func('sim_bless', 'void', ['void*', 'size_t', 'int']);
const sim_terraform = lib.func('sim_terraform', 'void', ['void*', 'size_t', 'uint8', 'int']);
const sim_get_religion_buffer = lib.func('sim_get_religion_buffer', 'uint8*', ['void*']);
const sim_set_event_callback = lib.func('sim_set_event_callback', 'void', ['void*', koffi.pointer(EventCallback)]);

// Phase 9: Season, Disaster, and Hero FFI
const sim_get_season = lib.func('sim_get_season', 'uint8', ['void*']);
const sim_get_current_tick = lib.func('sim_get_current_tick', 'uint64', ['void*']);
const sim_get_drought_buffer = lib.func('sim_get_drought_buffer', 'uint8*', ['void*']);
const sim_get_hero_count = lib.func('sim_get_hero_count', 'size_t', ['void*']);
const sim_get_hero_active_buffer = lib.func('sim_get_hero_active_buffer', 'bool*', ['void*']);
const sim_get_hero_owner_buffer = lib.func('sim_get_hero_owner_buffer', 'int16*', ['void*']);
const sim_get_hero_cell_buffer = lib.func('sim_get_hero_cell_buffer', 'size_t*', ['void*']);
const sim_get_hero_role_buffer = lib.func('sim_get_hero_role_buffer', 'uint8*', ['void*']);
const sim_trigger_earthquake = lib.func('sim_trigger_earthquake', 'void', ['void*', 'size_t', 'int']);
const sim_trigger_eruption = lib.func('sim_trigger_eruption', 'void', ['void*', 'size_t', 'int']);

console.log('Successfully loaded fantasy_map_simulator.dll');

let corePtr = null;
let cellCount = 0;
let mapWidth = 0;
let mapHeight = 0;

const buffers = {};

// Reference to WebSocket server to broadcast events
let activeWsClients = [];

const jsEventCallback = koffi.register((eventType, jsonPayload) => {
    const msg = JSON.stringify({
        type: 'sim_event',
        event_type: eventType,
        payload: JSON.parse(jsonPayload)
    });
    // Broadcast to all connected clients
    for (const client of activeWsClients) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(msg);
        }
    }
}, koffi.pointer(EventCallback));

function initSimulation(scale, seed) {
    if (corePtr) {
        sim_destroy(corePtr);
    }
    
    corePtr = sim_create(scale, seed);
    sim_set_event_callback(corePtr, jsEventCallback);
    
    // Koffi returns size_t as BigInt sometimes if it's large, but standard size_t we can coerce to Number
    cellCount = Number(sim_get_cell_count(corePtr));
    mapWidth = sim_get_map_width(corePtr);
    mapHeight = sim_get_map_height(corePtr);
    
    console.log(`Simulation created: ${mapWidth}x${mapHeight} (${cellCount} cells)`);
    
    // Get raw pointers
    const ptrBiome = sim_get_biome_buffer(corePtr);
    const ptrOwner = sim_get_owner_buffer(corePtr);
    const ptrCulture = sim_get_culture_buffer(corePtr);
    const ptrPop = sim_get_population_buffer(corePtr);
    const ptrGarrison = sim_get_garrison_buffer(corePtr);
    const ptrSupply = sim_get_supply_buffer(corePtr);
    const ptrBuildings = sim_get_building_mask_buffer(corePtr);
    const ptrResources = sim_get_resource_mask_buffer(corePtr);
    const ptrElevation = sim_get_elevation_buffer(corePtr);
    const ptrInfluence = sim_get_influence_buffer(corePtr);
    const ptrInfOwner = sim_get_influence_owner_buffer(corePtr);
    const ptrFlags = sim_get_flags_buffer(corePtr);
    
    // Army pointers
    buffers.armyActive = sim_get_army_active_buffer(corePtr);
    buffers.armyOwner = sim_get_army_owner_buffer(corePtr);
    buffers.armyCell = sim_get_army_cell_buffer(corePtr);
    buffers.armySize = sim_get_army_size_buffer(corePtr);
    buffers.armyMorale = sim_get_army_morale_buffer(corePtr);
    
    // Nation pointers
    buffers.nationActive = sim_get_nation_active_buffer(corePtr);
    buffers.nationPop = sim_get_nation_pop_buffer(corePtr);
    buffers.nationGarrison = sim_get_nation_garrison_buffer(corePtr);
    buffers.relations = sim_get_relations_buffer(corePtr);
    buffers.relationScores = sim_get_relation_scores_buffer(corePtr);
    
    // Store the raw pointers to decode them later dynamically
    buffers.biome = ptrBiome;
    buffers.owner = ptrOwner;
    buffers.culture = ptrCulture;
    buffers.population = ptrPop;
    buffers.garrison = ptrGarrison;
    buffers.supply = ptrSupply;
    buffers.buildings = ptrBuildings;
    buffers.resources = ptrResources;
    buffers.elevation = ptrElevation;
    buffers.influence = ptrInfluence;
    buffers.influenceOwner = ptrInfOwner;
    buffers.flags = ptrFlags;
    buffers.religion = sim_get_religion_buffer(corePtr);
    buffers.goldOutput = sim_get_gold_output_buffer(corePtr);
    buffers.nationGold = sim_get_nation_gold_buffer(corePtr);
    buffers.nationTradeIncome = sim_get_nation_trade_income_buffer(corePtr);
    buffers.nationGoldPerTick = sim_get_nation_gold_per_tick_buffer(corePtr);
    
    // Phase 9 buffers
    buffers.drought = sim_get_drought_buffer(corePtr);
    buffers.heroActive = sim_get_hero_active_buffer(corePtr);
    buffers.heroOwner = sim_get_hero_owner_buffer(corePtr);
    buffers.heroCell = sim_get_hero_cell_buffer(corePtr);
    buffers.heroRole = sim_get_hero_role_buffer(corePtr);
}

process.on('SIGINT', () => {
    if (corePtr) sim_destroy(corePtr);
    process.exit();
});

// --- 3. WebSocket Server ---
const wss = new WebSocket.Server({ port: 9800 });
console.log('WebSocket rendering bridge listening on ws://localhost:9800');

wss.on('connection', (ws) => {
    console.log('Frontend connected.');
    activeWsClients.push(ws);
    
    ws.on('close', () => {
        activeWsClients = activeWsClients.filter(c => c !== ws);
    });
    
    // Fast path to send binary buffers efficiently without json parse on every frame
    function sendBuffer(name, rawBuffer) {
        if (!rawBuffer) return;
        ws.send(JSON.stringify({ type: 'buffer_header', name: name }));
        ws.send(rawBuffer);
    }
    
    ws.on('message', (message) => {
        try {
            const msg = JSON.parse(message);
            
            switch (msg.type) {
                case 'create':
                    initSimulation(msg.scale || 1, msg.seed || 42);
                    ws.send(JSON.stringify({
                        type: 'created',
                        width: mapWidth,
                        height: mapHeight,
                        count: cellCount
                    }));
                    break;
                    
                case 'tick':
                    if (!corePtr) break;
                    const ticks = msg.amount || 1;
                    for (let i = 0; i < ticks; i++) {
                        sim_tick(corePtr);
                    }
                    ws.send(JSON.stringify({ type: 'tick_done' }));
                    break;
                    
                case 'spawn_nation':
                    if (!corePtr) break;
                    // str type handles conversion
                    const nationId = Number(sim_spawn_nation(
                        corePtr, 
                        msg.cellId, 
                        msg.raceId, 
                        msg.name
                    ));
                    ws.send(JSON.stringify({ 
                        type: 'nation_spawned', 
                        id: nationId,
                        cellId: msg.cellId
                    }));
                    break;
                    
                case 'meteor_strike':
                    if (!corePtr) break;
                    sim_meteor_strike(corePtr, msg.cellId, msg.radius || 3);
                    break;
                    
                case 'raise_mountain':
                    if (!corePtr) break;
                    sim_raise_mountain(corePtr, msg.cellId, msg.radius || 2);
                    break;
                    
                case 'plague':
                    if (!corePtr) break;
                    sim_plague(corePtr, msg.cellId, msg.radius || 4);
                    break;
                    
                case 'famine':
                    if (!corePtr) break;
                    sim_famine(corePtr, msg.cellId, msg.radius || 4);
                    break;
                    
                case 'bless':
                    if (!corePtr) break;
                    sim_bless(corePtr, msg.cellId, msg.radius || 4);
                    break;
                    
                case 'terraform':
                    if (!corePtr) break;
                    sim_terraform(corePtr, msg.cellId, msg.biomeId, msg.radius || 2);
                    break;
                    
                case 'get_buffer': {
                    let type = 'uint8';
                    if (msg.bufferName === 'owner' || msg.bufferName === 'influenceOwner' || msg.bufferName === 'culture') type = 'int16';
                    else if (msg.bufferName === 'population') type = 'double';
                    else if (['garrison', 'supply', 'elevation', 'influence'].includes(msg.bufferName)) type = 'float';
                    else if (msg.bufferName === 'buildings') type = 'uint32';
                    else if (msg.bufferName === 'resources') type = 'uint16';
                    else if (msg.bufferName === 'religion') type = 'uint8';
                    
                    const ptr = buffers[msg.bufferName];
                    if (ptr) {
                        const raw = koffi.decode(ptr, type, cellCount).buffer;
                        sendBuffer(msg.bufferName, raw);
                    }
                    break;
                }
                    
                case 'get_army_data': {
                    if (!corePtr) break;
                    const maxArmies = 1024; // Matching MAX_ARMIES in Rust
                    
                    const activeArr = koffi.decode(buffers.armyActive, 'bool', maxArmies);
                    const ownerArr = koffi.decode(buffers.armyOwner, 'int16', maxArmies);
                    // koffi.decode for size_t array sometimes returns bigints based on platform. Coerce to Number.
                    const cellArr = koffi.decode(buffers.armyCell, 'size_t', maxArmies);
                    const sizeArr = koffi.decode(buffers.armySize, 'double', maxArmies);
                    const moraleArr = koffi.decode(buffers.armyMorale, 'float', maxArmies);
                    
                    const activeArmies = [];
                    for (let i = 0; i < maxArmies; i++) {
                        if (activeArr[i]) {
                            activeArmies.push({
                                owner: ownerArr[i],
                                cellId: Number(cellArr[i]),
                                size: sizeArr[i],
                                morale: moraleArr[i]
                            });
                        }
                    }
                    
                    ws.send(JSON.stringify({
                        type: 'army_data',
                        armies: activeArmies
                    }));
                    break;
                }
                    
                case 'get_diplomacy_data': {
                    if (!corePtr) break;
                    const maxNations = 64; // MAX_NATIONS in Rust
                    
                    const activeArr = koffi.decode(buffers.nationActive, 'bool', maxNations);
                    const popArr = koffi.decode(buffers.nationPop, 'double', maxNations);
                    const garArr = koffi.decode(buffers.nationGarrison, 'double', maxNations);
                    const relArr = koffi.decode(buffers.relations, 'int8', maxNations * maxNations);
                    const scoresArr = koffi.decode(buffers.relationScores, 'float', maxNations * maxNations);
                    
                    const nationsData = [];
                    for (let i = 0; i < maxNations; i++) {
                        if (activeArr[i]) {
                            nationsData.push({
                                id: i,
                                population: popArr[i],
                                garrison: garArr[i]
                            });
                        }
                    }
                    
                    ws.send(JSON.stringify({
                        type: 'diplomacy_data',
                        nations: nationsData,
                        relations: Array.from(relArr), // Flat 64x64 matrix
                        relationScores: Array.from(scoresArr)
                    }));
                    break;
                }
                    
                case 'get_economy_data': {
                    if (!corePtr) break;
                    const maxNations = 64;
                    const activeArr = koffi.decode(buffers.nationActive, 'bool', maxNations);
                    const goldArr = koffi.decode(buffers.nationGold, 'double', maxNations);
                    const tradeArr = koffi.decode(buffers.nationTradeIncome, 'double', maxNations);
                    const gptArr = koffi.decode(buffers.nationGoldPerTick, 'double', maxNations);
                    
                    const econData = [];
                    for (let i = 0; i < maxNations; i++) {
                        if (activeArr[i]) {
                            econData.push({
                                id: i,
                                gold: goldArr[i],
                                tradeIncome: tradeArr[i],
                                goldPerTick: gptArr[i]
                            });
                        }
                    }
                    ws.send(JSON.stringify({
                        type: 'economy_data',
                        nations: econData
                    }));
                    break;
                }
                    
                case 'get_all_dynamic_buffers':
                    if (!corePtr) break;
                    sendBuffer('owner', koffi.decode(buffers.owner, 'int16', cellCount).buffer);
                    if (buffers.culture) sendBuffer('culture', koffi.decode(buffers.culture, 'int16', cellCount).buffer);
                    if (buffers.religion) sendBuffer('religion', koffi.decode(buffers.religion, 'uint8', cellCount).buffer);
                    if (buffers.goldOutput) sendBuffer('goldOutput', koffi.decode(buffers.goldOutput, 'float', cellCount).buffer);
                    sendBuffer('flags', koffi.decode(buffers.flags, 'uint8', cellCount).buffer);
                    sendBuffer('population', koffi.decode(buffers.population, 'double', cellCount).buffer);
                    sendBuffer('supply', koffi.decode(buffers.supply, 'float', cellCount).buffer);
                    sendBuffer('buildings', koffi.decode(buffers.buildings, 'uint32', cellCount).buffer);
                    if (buffers.drought) sendBuffer('drought', koffi.decode(buffers.drought, 'uint8', cellCount).buffer);
                    break;
                    
                case 'get_hero_data': {
                    if (!corePtr) break;
                    const maxHeroes = 256;
                    
                    const heroActive = koffi.decode(buffers.heroActive, 'bool', maxHeroes);
                    const heroOwner = koffi.decode(buffers.heroOwner, 'int16', maxHeroes);
                    const heroCell = koffi.decode(buffers.heroCell, 'size_t', maxHeroes);
                    const heroRole = koffi.decode(buffers.heroRole, 'uint8', maxHeroes);
                    
                    const activeHeroes = [];
                    for (let i = 0; i < maxHeroes; i++) {
                        if (heroActive[i]) {
                            activeHeroes.push({
                                owner: heroOwner[i],
                                cellId: Number(heroCell[i]),
                                role: heroRole[i]
                            });
                        }
                    }
                    
                    ws.send(JSON.stringify({
                        type: 'hero_data',
                        heroes: activeHeroes
                    }));
                    break;
                }
                    
                case 'get_season': {
                    if (!corePtr) break;
                    const season = sim_get_season(corePtr);
                    const tick = Number(sim_get_current_tick(corePtr));
                    const seasonNames = ['Spring', 'Summer', 'Autumn', 'Winter'];
                    ws.send(JSON.stringify({
                        type: 'season_data',
                        season: season,
                        seasonName: seasonNames[season] || 'Unknown',
                        tick: tick
                    }));
                    break;
                }
                    
                case 'trigger_earthquake':
                    if (!corePtr) break;
                    sim_trigger_earthquake(corePtr, msg.cellId, msg.radius || 3);
                    break;
                    
                case 'trigger_eruption':
                    if (!corePtr) break;
                    sim_trigger_eruption(corePtr, msg.cellId, msg.radius || 4);
                    break;
            }
        } catch (e) {
            console.error('Error handling message:', e);
        }
    });
});
