// js/sim/engine.js — High-Performance SoA Contagion, Upgrades, Bosses, Bridges & Fantasy Defense Engine

import {
    WORLD_W, WORLD_H, GRID_CELL, GRID_W, GRID_H, MAX_AGENTS,
    AGENT_CIVILIAN, AGENT_SHAMBLER, AGENT_RUNNER, AGENT_BRUTE, AGENT_NECROMANCER, AGENT_KNIGHT, AGENT_BLOATER,
    AGENT_MUTANT_JUGGERNAUT, AGENT_MUTANT_STALKER, AGENT_MUTANT_BROOD, MUTANT_SPECS,
    CIV_CALM, CIV_PANIC, CIV_SHELTERED,
    BUILDING_ROLES, COSTS, GARRISON_SPECS, GARRISON_UPGRADES, SPELL_SPECS
} from '../config.js';
import {
    pointInPolygon, polygonAreaAndCentroid, makeDistrictPolygon, distPointToPolyEdges
} from '../map/navGrid.js';

const HASH_CELL = 16;
const HASH_W = Math.ceil(WORLD_W / HASH_CELL); // 100
const HASH_H = Math.ceil(WORLD_H / HASH_CELL); // 75

function isMutantKind(k) {
    return k === AGENT_MUTANT_JUGGERNAUT || k === AGENT_MUTANT_STALKER || k === AGENT_MUTANT_BROOD;
}

function isZombieKind(k) {
    return k === AGENT_SHAMBLER || k === AGENT_RUNNER || k === AGENT_BRUTE ||
           k === AGENT_NECROMANCER || k === AGENT_BLOATER || isMutantKind(k);
}

export class SimulationEngine {
    constructor(navGrid, audio, roguelite) {
        this.nav = navGrid;
        this.audio = audio;
        this.roguelite = roguelite;

        // SoA Agent Buffers
        this.active = new Uint8Array(MAX_AGENTS);
        this.kind = new Uint8Array(MAX_AGENTS);
        this.substate = new Uint8Array(MAX_AGENTS);
        this.x = new Float32Array(MAX_AGENTS);
        this.y = new Float32Array(MAX_AGENTS);
        this.vx = new Float32Array(MAX_AGENTS);
        this.vy = new Float32Array(MAX_AGENTS);
        this.hp = new Float32Array(MAX_AGENTS);
        this.maxHp = new Float32Array(MAX_AGENTS);
        this.speed = new Float32Array(MAX_AGENTS);
        this.radius = new Float32Array(MAX_AGENTS);
        this.slowTimer = new Float32Array(MAX_AGENTS);
        this.freezeTimer = new Float32Array(MAX_AGENTS);
        this.attackCd = new Float32Array(MAX_AGENTS);
        this.flashTimer = new Float32Array(MAX_AGENTS);
        this.mutationProg = new Float32Array(MAX_AGENTS); // 0..100 -> evolves into Apex Mutant!
        this.squadId = new Int16Array(MAX_AGENTS);

        this.agentHighWater = 0;

        // Spatial Hash Grid (Zero-GC linked list)
        this.bucketHead = new Int32Array(HASH_W * HASH_H);
        this.nextAgent = new Int32Array(MAX_AGENTS);

        // Tactical World Objects
        this.mapData = null;
        this.phase = 'prep'; // 'prep' | 'outbreak' | 'victory' | 'defeat'
        this.gold = 620;
        this.mana = 65;
        this.maxMana = 160;
        this.elapsedTime = 0;

        this.sanctuaries = [];   // { id, x, y, radius, isStarter }
        this.walls = [];         // { id, x1, y1, x2, y2, isGate, hp, maxHp, cost }
        this.mines = [];         // { id, x, y, radius, damage, cost }
        this.convoys = [];       // { id, x, y, hp, maxHp, capacity, passengers, state, rallyX, rallyY, cost, rescuedTotal }
        this.garrisons = [];     // { id, building, type, level, shotCount, cd, kills, cost }
        this.knightSquads = [];  // { id, rallyX, rallyY, cost }
        this.outbreakRifts = []; // { x, y, active }

        // Dynamic Combat Visuals & Projectiles
        this.projectiles = [];
        this.fireZones = [];
        this.effects = [];
        this.dragons = [];
        this.meteors = [];
        this.floatingTexts = [];

        // Spell Cooldowns
        this.spellCds = { dragon: 0, frost: 0, meteor: 0, holy: 0 };

        // Stats
        this.initialCivilians = 0;
        this.stats = {
            saved: 0,
            civs: 0,
            zombies: 0,
            knights: 0,
            mutants: 0,
            kills: 0,
            civsLost: 0
        };
        this._killBountyCounter = 0;
        this._flowRebuildTimer = 0;
        this._landlockedTimer = 0;
        this._comboTextCd = 0;
        this._surgeTriggered = false;
        this._nextId = 1;

        // Visual & Event Callbacks
        this.cameraShake = 0;
        this.screenFlash = 0;
        this.onToast = null;
        this.onOutcome = null;
        this.onMapChanged = null;

        this.prepSnapshot = null;
    }

    // =========================================================================
    // Map & Stage Setup
    // =========================================================================

    loadStage(mapData, restoreSnapshot = null) {
        this.mapData = mapData;
        for (const b of mapData.buildings) b.garrison = null;

        this.nav.buildFromMap(mapData);
        if (this.onMapChanged) this.onMapChanged();

        this.active.fill(0);
        this.agentHighWater = 0;
        this.projectiles = [];
        this.fireZones = [];
        this.effects = [];
        this.dragons = [];
        this.meteors = [];
        this.floatingTexts = [];
        this.sanctuaries = [];
        this.walls = [];
        this.mines = [];
        this.convoys = [];
        this.garrisons = [];
        this.knightSquads = [];
        this.spellCds = { dragon: 0, frost: 0, meteor: 0, holy: 0 };
        this.elapsedTime = 0;
        this.phase = 'prep';
        this._killBountyCounter = 0;
        this._landlockedTimer = 0;
        this._comboTextCd = 0;
        this._surgeTriggered = false;

        const cfg = this.roguelite.getStageConfig();
        this.gold = cfg.startingGold;
        this.mana = cfg.startingMana;
        this.maxMana = cfg.maxMana;

        // Setup Outbreak Rifts on walkable spots
        this.outbreakRifts = [];
        const candidates = mapData.suggestedOutbreaks || [
            { x: 180, y: 180 }, { x: 1420, y: 1020 }, { x: 1420, y: 180 }, { x: 180, y: 1020 }
        ];
        for (let i = 0; i < cfg.outbreakRifts; i++) {
            const raw = candidates[i % candidates.length];
            const spot = this.nav.findNearestWalkablePoint(raw.x, raw.y, 28);
            this.outbreakRifts.push({ x: spot.x, y: spot.y, active: false });
        }

        if (restoreSnapshot) {
            this._applySnapshot(restoreSnapshot);
        } else {
            const sugSanc = mapData.suggestedSanctuary || { x: WORLD_W * 0.5, y: WORLD_H * 0.5 };
            const sSpot = this.nav.findNearestWalkablePoint(sugSanc.x, sugSanc.y, 28);
            const starterRad = 64 + this.roguelite.mods.sanctuaryRadiusBonus;
            const poly = makeDistrictPolygon(sSpot.x, sSpot.y, starterRad);
            this.sanctuaries.push(this._makeSanctuaryObj(poly, 0, true));
        }

        this.rebuildNavigation();

        this._spawnCivilians(cfg.civilianCount);
        this.initialCivilians = this.stats.civs + this.stats.saved;
        this.stats.kills = 0;
        this.stats.civsLost = 0;
        this.stats.zombies = 0;
    }

    _spawnCivilians(targetCount) {
        let spawned = 0;
        let attempts = 0;
        const maxAttempts = targetCount * 14;

        while (spawned < targetCount && attempts < maxAttempts) {
            attempts++;
            const wx = 32 + Math.random() * (WORLD_W - 64);
            const wy = 32 + Math.random() * (WORLD_H - 64);
            if (!this.nav.isWalkableForCivilian(wx, wy)) continue;

            let tooCloseRift = false;
            for (const r of this.outbreakRifts) {
                if (Math.hypot(wx - r.x, wy - r.y) < 42) { tooCloseRift = true; break; }
            }
            if (tooCloseRift) continue;

            const idx = this._allocAgent();
            if (idx === -1) break;
            this.active[idx] = 1;
            this.kind[idx] = AGENT_CIVILIAN;
            this.substate[idx] = CIV_CALM;
            this.x[idx] = wx;
            this.y[idx] = wy;
            this.vx[idx] = (Math.random() - 0.5) * 14;
            this.vy[idx] = (Math.random() - 0.5) * 14;
            this.hp[idx] = 20;
            this.maxHp[idx] = 20;
            this.speed[idx] = (24 + Math.random() * 8) * this.roguelite.mods.civSpeedMult;
            this.radius[idx] = 2.6;
            this.slowTimer[idx] = 0;
            this.freezeTimer[idx] = 0;
            this.attackCd[idx] = 0;
            this.flashTimer[idx] = 0;
            this.squadId[idx] = -1;
            spawned++;
        }
        this._recountStats();
    }

    _allocAgent() {
        for (let i = 0; i < this.agentHighWater; i++) {
            if (!this.active[i]) return i;
        }
        if (this.agentHighWater < MAX_AGENTS) {
            return this.agentHighWater++;
        }
        return -1;
    }

    // =========================================================================
    // Prep Snapshot & Instant Retry
    // =========================================================================

    savePrepSnapshot() {
        this.prepSnapshot = {
            gold: this.gold,
            sanctuaries: this.sanctuaries.map(s => ({
                x: s.x,
                y: s.y,
                poly: s.poly ? s.poly.map(p => [p[0], p[1]]) : null,
                cost: s.cost || 0,
                isStarter: !!s.isStarter
            })),
            walls: this.walls.map(w => ({ x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, isGate: w.isGate, cost: w.cost })),
            mines: this.mines.map(m => ({ x: m.x, y: m.y, radius: m.radius, damage: m.damage, cost: m.cost })),
            convoys: this.convoys.map(c => ({ x: c.x, y: c.y, cost: c.cost })),
            garrisons: this.garrisons.map(g => ({ buildingId: g.building.id, type: g.type, level: g.level, cost: g.cost })),
            knightSquads: this.knightSquads.map(ks => ({ rallyX: ks.rallyX, rallyY: ks.rallyY, cost: ks.cost }))
        };
    }

    _applySnapshot(snap) {
        const mods = this.roguelite.mods;
        this.gold = snap.gold;
        for (const s of snap.sanctuaries) {
            const poly = (s.poly && s.poly.length >= 3)
                ? s.poly.map(p => [p[0], p[1]])
                : makeDistrictPolygon(s.x, s.y, 64 + mods.sanctuaryRadiusBonus);
            this.sanctuaries.push(this._makeSanctuaryObj(poly, s.cost || 0, !!s.isStarter));
        }
        for (const w of snap.walls) {
            const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
            const maxHp = Math.round((w.isGate ? 520 : Math.max(320, len * 6.5)) * mods.wallHpMult);
            this.walls.push({
                id: this._nextId++,
                x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2,
                isGate: w.isGate, hp: maxHp, maxHp, cost: w.cost
            });
        }
        for (const m of (snap.mines || [])) {
            this.mines.push({ id: this._nextId++, x: m.x, y: m.y, radius: m.radius, damage: m.damage, cost: m.cost });
        }
        for (const c of (snap.convoys || [])) {
            this._spawnConvoyInternal(c.x, c.y, c.cost);
        }
        for (const g of snap.garrisons) {
            const b = this.mapData.buildings.find(b => b.id === g.buildingId);
            if (b) {
                const gar = { id: this._nextId++, building: b, type: g.type, level: g.level || 1, shotCount: 0, cd: 0, kills: 0, cost: g.cost };
                b.garrison = gar;
                this.garrisons.push(gar);
            }
        }
        for (const ks of snap.knightSquads) {
            this._spawnKnightSquadInternal(ks.rallyX, ks.rallyY, ks.cost);
        }
    }

    retryWithSavedPlan() {
        if (!this.mapData) return;
        this.loadStage(this.mapData, this.prepSnapshot);
    }

    // =========================================================================
    // Player Build, Upgrade & Command Actions
    // =========================================================================

    rebuildNavigation() {
        this.nav.applyWallsAndGates(this.walls);
        const hubs = this._sampleCivilianHubs();
        this.nav.recomputeFlowFields(this.sanctuaries, hubs);
    }

    _sampleCivilianHubs() {
        const hubs = [];
        for (let i = 0; i < this.agentHighWater && hubs.length < 10; i += 43) {
            if (this.active[i] && this.kind[i] === AGENT_CIVILIAN && this.substate[i] !== CIV_SHELTERED) {
                hubs.push({ x: this.x[i], y: this.y[i] });
            }
        }
        return hubs;
    }

    _spendGold(amount) {
        if (this.roguelite.getDifficulty().sandbox) return true;
        if (this.gold < amount) return false;
        this.gold -= amount;
        return true;
    }

    _makeSanctuaryObj(poly, cost = 0, isStarter = false) {
        const { area, cx, cy, bbox } = polygonAreaAndCentroid(poly);
        return {
            id: this._nextId++,
            x: cx,
            y: cy,
            poly,
            bbox,
            area,
            radius: Math.max(24, Math.sqrt(area / Math.PI)),
            cost,
            isStarter
        };
    }

    calcSanctuaryPolygonCost(area) {
        const mods = this.roguelite.mods;
        return Math.max(
            COSTS.sanctuaryMin,
            Math.round((area / 100) * COSTS.sanctuaryPer100m2 * (mods.sanctuaryCostMult || 1.0))
        );
    }

    isPointInSanctuary(wx, wy, sanc, pad = 0) {
        if (!sanc) return false;
        if (sanc.poly && sanc.poly.length >= 3 && sanc.bbox) {
            if (wx < sanc.bbox.minX - pad || wx > sanc.bbox.maxX + pad ||
                wy < sanc.bbox.minY - pad || wy > sanc.bbox.maxY + pad) {
                return false;
            }
            if (pointInPolygon(wx, wy, sanc.poly)) return true;
            if (pad > 0) return distPointToPolyEdges(wx, wy, sanc.poly) <= pad;
            return false;
        }
        return Math.hypot(wx - sanc.x, wy - sanc.y) < (sanc.radius + pad);
    }

    findSnapWallEndpoint(wx, wy, maxDist = 14) {
        let bestX = wx, bestY = wy, bestD = maxDist, snapped = false;
        for (const w of this.walls) {
            const d1 = Math.hypot(wx - w.x1, wy - w.y1);
            if (d1 < bestD) { bestD = d1; bestX = w.x1; bestY = w.y1; snapped = true; }
            const d2 = Math.hypot(wx - w.x2, wy - w.y2);
            if (d2 < bestD) { bestD = d2; bestX = w.x2; bestY = w.y2; snapped = true; }
        }
        return { x: bestX, y: bestY, snapped };
    }

    placeSanctuaryPolygon(rawPoints) {
        if (!rawPoints || rawPoints.length < 3) {
            this._toast('Güvenli Bölge oluşturmak için en az 3 köşe çizmelisin.', 'danger');
            return false;
        }
        const poly = rawPoints.map(p => [
            Math.max(8, Math.min(WORLD_W - 8, p[0])),
            Math.max(8, Math.min(WORLD_H - 8, p[1]))
        ]);
        const { area, cx, cy, bbox } = polygonAreaAndCentroid(poly);
        if (area < 1600) {
            this._toast('Çizilen bölge çok küçük! Daha geniş bir alan çevrele.', 'danger');
            return false;
        }
        // Verify at least one walkable street/open cell exists inside polygon
        let hasWalkable = false;
        const minGx = Math.max(0, Math.floor(bbox.minX / GRID_CELL));
        const maxGx = Math.min(GRID_W - 1, Math.ceil(bbox.maxX / GRID_CELL));
        const minGy = Math.max(0, Math.floor(bbox.minY / GRID_CELL));
        const maxGy = Math.min(GRID_H - 1, Math.ceil(bbox.maxY / GRID_CELL));
        outer: for (let gy = minGy; gy <= maxGy; gy++) {
            const wy = (gy + 0.5) * GRID_CELL;
            for (let gx = minGx; gx <= maxGx; gx++) {
                const wx = (gx + 0.5) * GRID_CELL;
                if (this.nav.isWalkableForCivilian(wx, wy) && pointInPolygon(wx, wy, poly)) {
                    hasWalkable = true;
                    break outer;
                }
            }
        }
        if (!hasWalkable) {
            this._toast('Güvenli Bölge içinde sivillerin yürüyebileceği sokak/açık alan olmalı!', 'danger');
            return false;
        }
        const cost = this.calcSanctuaryPolygonCost(area);
        if (!this._spendGold(cost)) {
            this._toast(`Yeterli Altın yok! (${cost}◆ gerekli)`, 'danger');
            return false;
        }
        const sanc = this._makeSanctuaryObj(poly, cost, false);
        this.sanctuaries.push(sanc);
        this.rebuildNavigation();
        this.audio.play('build');
        this.effects.push({ type: 'ring', x: cx, y: cy, r: 10, maxR: Math.min(120, sanc.radius), life: 0.5, maxLife: 0.5, color: '#67c7e2' });
        this._floatText(cx, cy - 10, `Güvenli Bölge (-${cost}◆)`, '#67c7e2');
        return true;
    }

    placeSanctuary(wx, wy) {
        const poly = makeDistrictPolygon(wx, wy, 60 + this.roguelite.mods.sanctuaryRadiusBonus);
        return this.placeSanctuaryPolygon(poly);
    }

    placeWall(x1, y1, x2, y2) {
        const len = Math.hypot(x2 - x1, y2 - y1);
        if (len < 12) return false;
        const cost = Math.max(COSTS.wallMin, Math.round(len * COSTS.wallPerMeter * this.roguelite.mods.wallCostMult));
        if (!this._spendGold(cost)) {
            this._toast(`Yeterli Altın yok! (${cost}◆ gerekli)`, 'danger');
            return false;
        }
        const maxHp = Math.round(Math.max(320, len * 6.5) * this.roguelite.mods.wallHpMult);
        this.walls.push({
            id: this._nextId++,
            x1, y1, x2, y2,
            isGate: false,
            hp: maxHp,
            maxHp,
            cost
        });
        this.rebuildNavigation();
        this.audio.play('build');
        return true;
    }

    placeGate(wx, wy, angle = 0) {
        if (!this.nav.isWalkableForCivilian(wx, wy)) {
            this._toast('Kutsal Kapı sadece yol veya açık alana kurulabilir.', 'danger');
            return false;
        }
        if (!this._spendGold(COSTS.gate)) {
            this._toast(`Yeterli Altın yok! (${COSTS.gate}◆ gerekli)`, 'danger');
            return false;
        }
        const half = 15;
        const dx = Math.cos(angle) * half;
        const dy = Math.sin(angle) * half;
        const maxHp = Math.round(520 * this.roguelite.mods.wallHpMult);
        this.walls.push({
            id: this._nextId++,
            x1: wx - dx, y1: wy - dy,
            x2: wx + dx, y2: wy + dy,
            isGate: true,
            hp: maxHp,
            maxHp,
            cost: COSTS.gate
        });
        this.rebuildNavigation();
        this.audio.play('build');
        this.effects.push({ type: 'ring', x: wx, y: wy, r: 6, maxR: 28, life: 0.35, maxLife: 0.35, color: '#52c48a' });
        return true;
    }

    placeGarrison(wx, wy, type) {
        const spec = GARRISON_SPECS[type];
        if (!spec) return false;
        const building = this.nav.findBuildingAt(wx, wy);
        if (!building) {
            this._toast('Birlik yerleştirmek için haritadaki gerçek bir BİNANIN üstüne tıkla!', 'danger');
            return false;
        }
        if (building.garrison) {
            // Clicking same garrison type directly upgrades it!
            if (building.garrison.type === type) {
                return this.upgradeGarrison(building);
            }
            this._toast('Bu binada başka garnizon var. Kaldırmak için X veya yükseltmek için Seç (ESC) ile tıkla.', 'danger');
            return false;
        }
        if (!this._spendGold(spec.cost)) {
            this._toast(`Yeterli Altın yok! (${spec.cost}◆ gerekli)`, 'danger');
            return false;
        }
        const gar = {
            id: this._nextId++,
            building,
            type,
            level: 1,
            shotCount: 0,
            cd: 0,
            kills: 0,
            cost: spec.cost
        };
        building.garrison = gar;
        this.garrisons.push(gar);
        this.audio.play('build');
        this.effects.push({ type: 'ring', x: building.cx, y: building.cy, r: 8, maxR: 42, life: 0.38, maxLife: 0.38, color: spec.color });

        const roleInfo = BUILDING_ROLES[building.role];
        if (building.role !== 'standard') {
            this._toast(`${roleInfo.label} bonusu aktif!`, 'success');
        }
        return true;
    }

    getUpgradeCost(gar) {
        if (!gar || gar.level >= 3) return null;
        const nextTier = GARRISON_UPGRADES[gar.level + 1];
        return Math.round(nextTier.cost * this.roguelite.mods.upgradeCostMult);
    }

    upgradeGarrison(building) {
        if (!building || !building.garrison) return false;
        const gar = building.garrison;
        if (gar.level >= 3) {
            this._toast('Bu kule zaten Usta (Sv.3) seviyesinde!', 'info');
            return false;
        }
        const cost = this.getUpgradeCost(gar);
        if (!this._spendGold(cost)) {
            this._toast(`Yükseltme için ${cost}◆ gerekli!`, 'danger');
            return false;
        }
        gar.level += 1;
        gar.cost += cost;
        this.audio.play('relic');
        const spec = GARRISON_SPECS[gar.type];
        this.effects.push({ type: 'ring', x: building.cx, y: building.cy, r: 10, maxR: 56, life: 0.45, maxLife: 0.45, color: '#eec56f' });
        this._floatText(building.cx, building.cy - 10, `★ SV.${gar.level}`, '#eec56f');
        if (gar.level === 3) {
            this._toast(`${spec.lv3Name} aktif oldu!`, 'success');
        } else {
            this._toast(`${spec.name} Seviye ${gar.level} oldu!`, 'success');
        }
        return true;
    }

    placeKnightSquad(wx, wy) {
        if (!this.nav.isWalkableForCivilian(wx, wy)) {
            this._toast('Şövalyeler sokak veya açık alana konuşlandırılmalı.', 'danger');
            return false;
        }
        if (!this._spendGold(COSTS.knights)) {
            this._toast(`Yeterli Altın yok! (${COSTS.knights}◆ gerekli)`, 'danger');
            return false;
        }
        this._spawnKnightSquadInternal(wx, wy, COSTS.knights);
        this.audio.play('build');
        this.effects.push({ type: 'ring', x: wx, y: wy, r: 6, maxR: 36, life: 0.35, maxLife: 0.35, color: '#5b8ef2' });
        return true;
    }

    _spawnKnightSquadInternal(wx, wy, cost) {
        const sid = this._nextId++;
        const squad = { id: sid, rallyX: wx, rallyY: wy, cost };
        this.knightSquads.push(squad);

        const count = 6 + this.roguelite.mods.knightCountBonus;
        const hp = 150 * this.roguelite.mods.knightHpMult;

        for (let k = 0; k < count; k++) {
            const ang = (Math.PI * 2 * k) / count;
            const px = wx + Math.cos(ang) * 10;
            const py = wy + Math.sin(ang) * 10;
            const idx = this._allocAgent();
            if (idx === -1) break;
            this.active[idx] = 1;
            this.kind[idx] = AGENT_KNIGHT;
            this.substate[idx] = 0;
            this.x[idx] = px;
            this.y[idx] = py;
            this.vx[idx] = 0;
            this.vy[idx] = 0;
            this.hp[idx] = hp;
            this.maxHp[idx] = hp;
            this.speed[idx] = 50;
            this.radius[idx] = 3.5;
            this.slowTimer[idx] = 0;
            this.freezeTimer[idx] = 0;
            this.attackCd[idx] = 0;
            this.flashTimer[idx] = 0;
            this.squadId[idx] = sid;
        }
    }

    rallyNearestKnightSquad(squadId, wx, wy) {
        const sq = this.knightSquads.find(s => s.id === squadId);
        if (!sq) return false;
        const spot = this.nav.findNearestWalkablePoint(wx, wy, 10);
        sq.rallyX = spot.x;
        sq.rallyY = spot.y;
        this.effects.push({ type: 'ring', x: spot.x, y: spot.y, r: 4, maxR: 26, life: 0.35, maxLife: 0.35, color: '#5b8ef2' });
        this.audio.play('build');
        return true;
    }

    findKnightSquadNear(wx, wy, maxDist = 28) {
        let best = null, bestD = maxDist;
        for (const sq of this.knightSquads) {
            const d = Math.hypot(sq.rallyX - wx, sq.rallyY - wy);
            if (d < bestD) { bestD = d; best = sq; }
        }
        return best;
    }

    getMineCost() {
        return Math.max(10, Math.round(COSTS.mine * this.roguelite.mods.mineCostMult));
    }

    placeMine(wx, wy) {
        if (!this.nav.isWalkableForCivilian(wx, wy)) {
            this._toast('Rünik Mayın sadece yol, köprü veya açık alana kurulabilir.', 'danger');
            return false;
        }
        const cost = this.getMineCost();
        if (!this._spendGold(cost)) {
            this._toast(`Yeterli Altın yok! (${cost}◆ gerekli)`, 'danger');
            return false;
        }
        this.mines.push({
            id: this._nextId++,
            x: wx, y: wy,
            radius: Math.round(64 * this.roguelite.mods.mineRadiusMult),
            damage: 195,
            cost
        });
        this.audio.play('build');
        this.effects.push({ type: 'ring', x: wx, y: wy, r: 4, maxR: 22, life: 0.3, maxLife: 0.3, color: '#e87e38' });
        return true;
    }

    placeConvoy(wx, wy) {
        if (!this.nav.isWalkableForCivilian(wx, wy)) {
            this._toast('Tahliye Konvoyu sokak veya açık alana konuşlandırılmalı.', 'danger');
            return false;
        }
        if (!this._spendGold(COSTS.convoy)) {
            this._toast(`Yeterli Altın yok! (${COSTS.convoy}◆ gerekli)`, 'danger');
            return false;
        }
        this._spawnConvoyInternal(wx, wy, COSTS.convoy);
        this.audio.play('build');
        this.effects.push({ type: 'ring', x: wx, y: wy, r: 6, maxR: 38, life: 0.38, maxLife: 0.38, color: '#67c7e2' });
        this._toast('Zırhlı Tahliye Konvoyu göreve hazır! Sıkışan sivilleri toplayıp Sığınağa taşıyacak.', 'success');
        return true;
    }

    _spawnConvoyInternal(wx, wy, cost) {
        const mods = this.roguelite.mods;
        const maxHp = 440;
        this.convoys.push({
            id: this._nextId++,
            x: wx, y: wy,
            vx: 0, vy: 0,
            angle: 0,
            hp: maxHp,
            maxHp,
            capacity: 28 + mods.convoyCapBonus,
            passengers: 0,
            state: 'seek', // 'seek' | 'return'
            rallyX: null,
            rallyY: null,
            cost,
            rescuedTotal: 0
        });
    }

    findConvoyNear(wx, wy, maxDist = 24) {
        let best = null, bestD = maxDist;
        for (const c of this.convoys) {
            const d = Math.hypot(c.x - wx, c.y - wy);
            if (d < bestD) { bestD = d; best = c; }
        }
        return best;
    }

    rallyConvoy(convoyId, wx, wy) {
        const c = this.convoys.find(x => x.id === convoyId);
        if (!c) return false;
        const spot = this.nav.findNearestWalkablePoint(wx, wy, 12);
        c.rallyX = spot.x;
        c.rallyY = spot.y;
        c.state = 'seek';
        this.effects.push({ type: 'ring', x: spot.x, y: spot.y, r: 4, maxR: 28, life: 0.35, maxLife: 0.35, color: '#67c7e2' });
        this.audio.play('build');
        return true;
    }

    demolishAt(wx, wy) {
        const refundRate = this.phase === 'prep' ? 1.0 : 0.5;
        const isSandbox = this.roguelite.getDifficulty().sandbox;

        const b = this.nav.findBuildingAt(wx, wy);
        if (b && b.garrison) {
            const refund = isSandbox ? 0 : Math.round(b.garrison.cost * refundRate);
            this.gold += refund;
            this.garrisons = this.garrisons.filter(g => g.id !== b.garrison.id);
            b.garrison = null;
            this.audio.play('demolish');
            if (refund > 0) this._floatText(b.cx, b.cy, `+${refund}◆`, '#eec56f');
            return true;
        }

        // Check Runic Mines
        for (let i = this.mines.length - 1; i >= 0; i--) {
            const m = this.mines[i];
            if (Math.hypot(wx - m.x, wy - m.y) < 18) {
                const refund = isSandbox ? 0 : Math.round(m.cost * refundRate);
                this.gold += refund;
                this.mines.splice(i, 1);
                this.audio.play('demolish');
                if (refund > 0) this._floatText(m.x, m.y, `+${refund}◆`, '#eec56f');
                return true;
            }
        }

        // Check Evac Convoys
        const cv = this.findConvoyNear(wx, wy, 22);
        if (cv) {
            const refund = isSandbox ? 0 : Math.round(cv.cost * refundRate);
            this.gold += refund;
            this.convoys = this.convoys.filter(c => c.id !== cv.id);
            this.audio.play('demolish');
            if (refund > 0) this._floatText(cv.x, cv.y, `+${refund}◆`, '#eec56f');
            return true;
        }

        for (let i = this.walls.length - 1; i >= 0; i--) {
            const w = this.walls[i];
            if (this._distToSeg(wx, wy, w.x1, w.y1, w.x2, w.y2) < 14) {
                const refund = isSandbox ? 0 : Math.round(w.cost * refundRate);
                this.gold += refund;
                this.walls.splice(i, 1);
                this.rebuildNavigation();
                this.audio.play('demolish');
                if (refund > 0) this._floatText(wx, wy, `+${refund}◆`, '#eec56f');
                return true;
            }
        }

        const sq = this.findKnightSquadNear(wx, wy, 22);
        if (sq) {
            const refund = isSandbox ? 0 : Math.round(sq.cost * refundRate);
            this.gold += refund;
            for (let i = 0; i < this.agentHighWater; i++) {
                if (this.active[i] && this.kind[i] === AGENT_KNIGHT && this.squadId[i] === sq.id) {
                    this.active[i] = 0;
                }
            }
            this.knightSquads = this.knightSquads.filter(s => s.id !== sq.id);
            this.audio.play('demolish');
            if (refund > 0) this._floatText(wx, wy, `+${refund}◆`, '#eec56f');
            return true;
        }

        for (let i = this.sanctuaries.length - 1; i >= 0; i--) {
            const s = this.sanctuaries[i];
            if (this.isPointInSanctuary(wx, wy, s) || Math.hypot(wx - s.x, wy - s.y) < 28) {
                if (this.sanctuaries.length <= 1) {
                    this._toast('Şehirde en az 1 Kutsal Sığınak bulunmalı!', 'danger');
                    return false;
                }
                const baseCost = s.cost || COSTS.sanctuary;
                const refund = (s.isStarter || isSandbox) ? 0 : Math.round(baseCost * refundRate);
                this.gold += refund;
                this.sanctuaries.splice(i, 1);
                this.rebuildNavigation();
                this.audio.play('demolish');
                if (refund > 0) this._floatText(s.x, s.y, `+${refund}◆`, '#eec56f');
                return true;
            }
        }
        return false;
    }

    // =========================================================================
    // Scenario & Map Editor API
    // =========================================================================

    editorToggleRift(wx, wy) {
        if (!this.mapData) return;
        for (let i = this.outbreakRifts.length - 1; i >= 0; i--) {
            if (Math.hypot(this.outbreakRifts[i].x - wx, this.outbreakRifts[i].y - wy) < 28) {
                if (this.outbreakRifts.length <= 1) {
                    this._toast('Haritada en az 1 Salgın Başlangıç Noktası olmalı!', 'danger');
                    return;
                }
                this.outbreakRifts.splice(i, 1);
                this.mapData.suggestedOutbreaks = this.outbreakRifts.map(r => ({ x: r.x, y: r.y }));
                this.audio.play('demolish');
                return;
            }
        }
        const spot = this.nav.findNearestWalkablePoint(wx, wy, 12);
        this.outbreakRifts.push({ x: spot.x, y: spot.y, active: false });
        this.mapData.suggestedOutbreaks = this.outbreakRifts.map(r => ({ x: r.x, y: r.y }));
        this.audio.play('build');
    }

    editorAddBuilding(wx, wy, role = 'standard') {
        if (!this.mapData) return;
        const w = 44, h = 36;
        const x = wx - w * 0.5, y = wy - h * 0.5;
        const poly = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
        const maxId = this.mapData.buildings.reduce((m, b) => Math.max(m, b.id), 0);
        const roleLabel = BUILDING_ROLES[role]?.label?.split(' ')[0] || 'Bina';
        this.mapData.buildings.push({
            id: maxId + 1,
            name: `${roleLabel} #${maxId + 1}`,
            role,
            poly,
            cx: wx, cy: wy,
            minX: x, minY: y, maxX: x + w, maxY: y + h,
            radius: Math.hypot(w, h) * 0.5,
            garrison: null
        });
        this.nav.buildFromMap(this.mapData);
        this.rebuildNavigation();
        if (this.onMapChanged) this.onMapChanged();
        this.audio.play('build');
    }

    editorAddBridge(x1, y1, x2, y2) {
        if (!this.mapData || Math.hypot(x2 - x1, y2 - y1) < 20) return;
        this.mapData.bridges.push({
            pts: [[x1, y1], [x2, y2]],
            width: 24,
            name: `Özel Köprü #${this.mapData.bridges.length + 1}`,
            collapsed: false
        });
        this.nav.buildFromMap(this.mapData);
        this.rebuildNavigation();
        if (this.onMapChanged) this.onMapChanged();
        this.audio.play('build');
    }

    editorAddWater(wx, wy) {
        if (!this.mapData) return;
        const r = 46;
        const poly = [];
        for (let i = 0; i < 10; i++) {
            const ang = (Math.PI * 2 * i) / 10;
            poly.push([wx + Math.cos(ang) * r, wy + Math.sin(ang) * r * 0.8]);
        }
        this.mapData.waters.push(poly);
        this.nav.buildFromMap(this.mapData);
        this.rebuildNavigation();
        if (this.onMapChanged) this.onMapChanged();
        this.audio.play('build');
    }

    editorEraseAt(wx, wy) {
        if (!this.mapData) return;
        // 1. Building
        const b = this.nav.findBuildingAt(wx, wy);
        if (b) {
            if (b.garrison) this.garrisons = this.garrisons.filter(g => g.id !== b.garrison.id);
            this.mapData.buildings = this.mapData.buildings.filter(x => x.id !== b.id);
            this.nav.buildFromMap(this.mapData);
            this.rebuildNavigation();
            if (this.onMapChanged) this.onMapChanged();
            this.audio.play('demolish');
            return;
        }
        // 2. Bridge
        for (let i = this.mapData.bridges.length - 1; i >= 0; i--) {
            const pts = this.mapData.bridges[i].pts;
            if (pts && pts.length >= 2 && this._distToSeg(wx, wy, pts[0][0], pts[0][1], pts[pts.length - 1][0], pts[pts.length - 1][1]) < 22) {
                this.mapData.bridges.splice(i, 1);
                this.nav.buildFromMap(this.mapData);
                this.rebuildNavigation();
                if (this.onMapChanged) this.onMapChanged();
                this.audio.play('demolish');
                return;
            }
        }
        // 3. Water polygon (by centroid proximity)
        for (let i = this.mapData.waters.length - 1; i >= 0; i--) {
            const w = this.mapData.waters[i];
            if (this.nav._pointInPoly(wx, wy, w)) {
                this.mapData.waters.splice(i, 1);
                this.nav.buildFromMap(this.mapData);
                this.rebuildNavigation();
                if (this.onMapChanged) this.onMapChanged();
                this.audio.play('demolish');
                return;
            }
        }
        // 4. Outbreak rift
        this.editorToggleRift(wx, wy);
    }

    exportMapJson() {
        if (!this.mapData) return '';
        const clean = {
            id: this.mapData.id || 'custom_map',
            name: this.mapData.name + (this.mapData.name.includes('(Özel)') ? '' : ' (Özel)'),
            tag: 'ÖZEL SENARYO',
            desc: 'Harita Editörü ile özelleştirilmiş senaryo.',
            waters: this.mapData.waters,
            parks: this.mapData.parks,
            roads: this.mapData.roads,
            bridges: this.mapData.bridges.map(br => ({ pts: br.pts, width: br.width, name: br.name })),
            buildings: this.mapData.buildings.map(b => ({ id: b.id, name: b.name, role: b.role, poly: b.poly, cx: b.cx, cy: b.cy, minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY, radius: b.radius })),
            suggestedOutbreaks: this.outbreakRifts.map(r => ({ x: r.x, y: r.y })),
            suggestedSanctuary: this.sanctuaries[0] ? { x: this.sanctuaries[0].x, y: this.sanctuaries[0].y } : { x: WORLD_W * 0.5, y: WORLD_H * 0.5 }
        };
        return JSON.stringify(clean);
    }

    importMapJson(jsonStr) {
        const parsed = JSON.parse(jsonStr);
        if (!parsed || !Array.isArray(parsed.buildings) || !Array.isArray(parsed.roads)) {
            throw new Error('Geçersiz harita JSON formatı.');
        }
        parsed.waters = parsed.waters || [];
        parsed.parks = parsed.parks || [];
        parsed.bridges = parsed.bridges || [];
        for (const b of parsed.buildings) b.garrison = null;
        return parsed;
    }

    // =========================================================================
    // Active Fantasy Spells (Live Combat)
    // =========================================================================

    getSpellManaCost(spellKey) {
        const spec = SPELL_SPECS[spellKey];
        if (!spec) return 0;
        if (this.roguelite.getDifficulty().sandbox) return 0;
        if (spellKey === 'dragon') return Math.round(spec.manaCost * this.roguelite.mods.dragonManaMult);
        return spec.manaCost;
    }

    castSpell(spellKey, wx, wy) {
        if (this.phase !== 'outbreak') {
            this._toast('Savaş büyüleri sadece salgın başladığında kullanılabilir!', 'danger');
            return false;
        }
        const spec = SPELL_SPECS[spellKey];
        if (!spec) return false;
        const isSandbox = this.roguelite.getDifficulty().sandbox;

        if (!isSandbox && this.spellCds[spellKey] > 0) {
            this._toast(`${spec.name} bekleme süresinde (${Math.ceil(this.spellCds[spellKey])}sn).`, 'danger');
            return false;
        }
        const cost = this.getSpellManaCost(spellKey);
        if (!isSandbox && this.mana < cost) {
            this._toast(`Yeterli Mana yok! (${cost}✦ gerekli)`, 'danger');
            return false;
        }

        const mods = this.roguelite.mods;
        if (!isSandbox) {
            this.mana -= cost;
            this.spellCds[spellKey] = spec.cooldown * mods.spellCdMult;
        } else {
            this.spellCds[spellKey] = 1.5;
        }

        if (spellKey === 'dragon') {
            this.dragons.push({
                cx: wx, cy: wy,
                radius: spec.radius,
                angle: Math.random() * Math.PI * 2,
                timeLeft: spec.duration + mods.dragonDurationBonus,
                barrageCd: 0.35,
                damage: spec.damage * mods.dragonDamageMult,
                splash: spec.breathSplash
            });
            this.audio.play('dragon');
            this._toast('Ejderha gökyüzünden iniyor!', 'success');
        } else if (spellKey === 'frost') {
            const rad = spec.radius + mods.frostAreaBonus;
            const dur = spec.freezeDuration + mods.frostDurationBonus;
            this._applyFrostNova(wx, wy, rad, dur, spec.damage);
            this.audio.play('frost');
            this.effects.push({ type: 'frost_nova', x: wx, y: wy, r: 10, maxR: rad, life: 0.7, maxLife: 0.7, color: '#7ad1ff' });
        } else if (spellKey === 'meteor') {
            const count = mods.meteorCount;
            for (let m = 0; m < count; m++) {
                const ox = m === 0 ? 0 : (Math.random() - 0.5) * 65;
                const oy = m === 0 ? 0 : (Math.random() - 0.5) * 65;
                this.meteors.push({
                    x: wx + ox,
                    y: wy + oy,
                    radius: spec.radius,
                    delay: spec.delay + m * 0.7,
                    maxDelay: spec.delay + m * 0.7,
                    damage: spec.damage,
                    hurtsCivs: spec.hurtsCivilians,
                    collapsesBridges: spec.collapsesBridges
                });
            }
            this.audio.play('outbreak');
            this._toast('Güneş Meteoru çağrıldı! Köprüleri yıkabilir & sivillere zarar verebilir!', 'danger');
        } else if (spellKey === 'holy') {
            const rad = spec.radius + mods.holyBonusRadius;
            this._applyHolyWard(wx, wy, rad, spec.healPct, spec.knockback);
            this.audio.play('relic');
            this.effects.push({ type: 'holy_ward', x: wx, y: wy, r: 12, maxR: rad, life: 0.75, maxLife: 0.75, color: '#f3d586' });
            this._toast('Kutsal Kalkan duvarları onardı ve zombileri püskürttü!', 'success');
        }
        return true;
    }

    _applyHolyWard(wx, wy, rad, healPct, knockback) {
        const mods = this.roguelite.mods;
        // Heal walls & gates in radius
        for (const w of this.walls) {
            const mx = (w.x1 + w.x2) * 0.5;
            const my = (w.y1 + w.y2) * 0.5;
            if (Math.hypot(mx - wx, my - wy) <= rad + 20) {
                w.hp = mods.holyFullHeal ? w.maxHp : Math.min(w.maxHp, w.hp + w.maxHp * healPct);
            }
        }
        // Heal knights & push back zombies
        this._forEachInRadius(wx, wy, rad, (j, dx, dy, d2) => {
            const jk = this.kind[j];
            if (jk === AGENT_KNIGHT) {
                this.hp[j] = this.maxHp[j];
                this.flashTimer[j] = 0.25;
            } else if (isZombieKind(jk)) {
                const dist = Math.sqrt(d2) + 0.1;
                const push = jk === AGENT_MUTANT_JUGGERNAUT ? knockback * 0.2 : (isMutantKind(jk) ? knockback * 0.45 : knockback);
                const nx = this.x[j] + (dx / dist) * push;
                const ny = this.y[j] + (dy / dist) * push;
                if (this.nav.isWalkableForZombie(nx, ny)) {
                    this.x[j] = nx;
                    this.y[j] = ny;
                }
                this.slowTimer[j] = Math.max(this.slowTimer[j], 2.5);
                if (mods.holyDamage > 0) this._damageZombie(j, mods.holyDamage, false);
            }
        });
    }

    // =========================================================================
    // Start Outbreak & Dynamic Mutation Evolution
    // =========================================================================

    startOutbreak() {
        if (this.phase !== 'prep') return;
        this.savePrepSnapshot();
        this.phase = 'outbreak';
        this.rebuildNavigation();

        const cfg = this.roguelite.getStageConfig();
        const mods = this.roguelite.mods;
        const diff = this.roguelite.getDifficulty();

        for (let ri = 0; ri < this.outbreakRifts.length; ri++) {
            const rift = this.outbreakRifts[ri];
            rift.active = true;
            this.effects.push({ type: 'ring', x: rift.x, y: rift.y, r: 10, maxR: 120, life: 0.85, maxLife: 0.85, color: '#e04d42' });

            for (let i = 0; i < cfg.initialZombiesPerRift; i++) {
                const ang = Math.random() * Math.PI * 2;
                const dist = Math.random() * 28;
                const px = rift.x + Math.cos(ang) * dist;
                const py = rift.y + Math.sin(ang) * dist;
                if (!this.nav.isWalkableForZombie(px, py)) continue;
                const isRunner = Math.random() < cfg.runnerRatio;
                this._spawnZombie(px, py, isRunner ? AGENT_RUNNER : AGENT_SHAMBLER, mods, diff);
            }

            const bloatersHere = Math.ceil(cfg.bloaterCount / this.outbreakRifts.length);
            for (let bl = 0; bl < bloatersHere; bl++) {
                this._spawnZombie(rift.x + (Math.random() - 0.5) * 24, rift.y + (Math.random() - 0.5) * 24, AGENT_BLOATER, mods, diff);
            }

            const brutesHere = Math.ceil(cfg.bruteCount / this.outbreakRifts.length);
            for (let b = 0; b < brutesHere; b++) {
                this._spawnZombie(rift.x + (Math.random() - 0.5) * 24, rift.y + (Math.random() - 0.5) * 24, AGENT_BRUTE, mods, diff);
            }

            const necrosHere = Math.ceil(cfg.necromancerCount / this.outbreakRifts.length);
            for (let n = 0; n < necrosHere; n++) {
                this._spawnZombie(rift.x + (Math.random() - 0.5) * 22, rift.y + (Math.random() - 0.5) * 22, AGENT_NECROMANCER, mods, diff);
            }
        }

        this.cameraShake = 10;
        this.audio.play('outbreak');
        this._toast('SALGIN BAŞLADI! Beslenen veya duvar döven zombiler MUTASYON geçirebilir!', 'danger');
        this._recountStats();
    }

    spawnSandboxHorde(wx, wy) {
        if (this.phase !== 'outbreak') return;
        const spot = this.nav.findNearestWalkablePoint(wx, wy, 12);
        const mods = this.roguelite.mods;
        const diff = this.roguelite.getDifficulty();
        for (let i = 0; i < 45; i++) {
            const ang = Math.random() * Math.PI * 2;
            const d = Math.random() * 26;
            const k = i === 0 ? AGENT_BRUTE : (i < 12 ? AGENT_RUNNER : AGENT_SHAMBLER);
            this._spawnZombie(spot.x + Math.cos(ang) * d, spot.y + Math.sin(ang) * d, k, mods, diff);
        }
        this.effects.push({ type: 'ring', x: spot.x, y: spot.y, r: 6, maxR: 60, life: 0.5, maxLife: 0.5, color: '#e04d42' });
        this.audio.play('outbreak');
    }

    _spawnZombie(wx, wy, zKind, mods, diff) {
        const idx = this._allocAgent();
        if (idx === -1) return -1;
        const stageBoost = (1 + (this.roguelite.stage - 1) * 0.14) * diff.zombieHpMult;
        const spdMult = mods.zombieSpeedMult * diff.zombieSpeedMult;

        this.active[idx] = 1;
        this.kind[idx] = zKind;
        this.substate[idx] = 0;
        this.x[idx] = wx;
        this.y[idx] = wy;
        this.vx[idx] = 0;
        this.vy[idx] = 0;
        this.slowTimer[idx] = 0;
        this.freezeTimer[idx] = 0;
        this.attackCd[idx] = 0;
        this.flashTimer[idx] = 0.25;
        this.mutationProg[idx] = 0;
        this.squadId[idx] = -1;

        if (zKind === AGENT_RUNNER) {
            this.hp[idx] = 36 * stageBoost;
            this.speed[idx] = 56 * spdMult;
            this.radius[idx] = 2.7;
        } else if (zKind === AGENT_BLOATER) {
            this.hp[idx] = 115 * stageBoost;
            this.speed[idx] = 31 * spdMult;
            this.radius[idx] = 4.6;
        } else if (zKind === AGENT_BRUTE) {
            this.hp[idx] = 250 * stageBoost;
            this.speed[idx] = 28 * spdMult;
            this.radius[idx] = 5.4;
        } else if (zKind === AGENT_NECROMANCER) {
            this.hp[idx] = 140 * stageBoost;
            this.speed[idx] = 32 * spdMult;
            this.radius[idx] = 4.5;
            this.attackCd[idx] = 3.5;
        } else {
            this.hp[idx] = 52 * stageBoost;
            this.speed[idx] = (34 + Math.random() * 8) * spdMult;
            this.radius[idx] = 3.0;
        }
        this.maxHp[idx] = this.hp[idx];
        return idx;
    }

    _addMutation(idx, amount, targetStrain) {
        if (!this.active[idx]) return;
        const k = this.kind[idx];
        if (k === AGENT_CIVILIAN || k === AGENT_KNIGHT || isMutantKind(k)) return;

        const cfg = this.roguelite.getStageConfig();
        if (this.stats.mutants >= cfg.maxMutants) return;

        this.mutationProg[idx] += amount * cfg.mutationRate * this.roguelite.mods.mutationRateMult;
        if (this.mutationProg[idx] >= 100) {
            this._evolveIntoMutant(idx, targetStrain);
        }
    }

    _evolveIntoMutant(idx, strain) {
        const spec = MUTANT_SPECS[strain];
        if (!spec) return;
        const mods = this.roguelite.mods;
        const diff = this.roguelite.getDifficulty();
        const stageBoost = (1 + (this.roguelite.stage - 1) * 0.16) * diff.zombieHpMult;
        const spdMult = mods.zombieSpeedMult * diff.zombieSpeedMult;

        this.kind[idx] = strain;
        this.mutationProg[idx] = 100;
        this.hp[idx] = spec.hp * stageBoost;
        this.maxHp[idx] = this.hp[idx];
        this.speed[idx] = spec.speed * spdMult;
        this.radius[idx] = spec.radius;
        this.flashTimer[idx] = 0.55;
        this.attackCd[idx] = strain === AGENT_MUTANT_BROOD ? 3.2 : 0.4;
        this.stats.mutants = (this.stats.mutants || 0) + 1;

        const mx = this.x[idx], my = this.y[idx];
        this.effects.push({ type: 'ring', x: mx, y: my, r: 6, maxR: 62, life: 0.65, maxLife: 0.65, color: spec.barColor });
        this._floatText(mx, my - 12, `🧬 ${spec.name}!`, spec.textColor);
        this.cameraShake = Math.max(this.cameraShake, 7);
        this.audio.play('outbreak');
        this._toast(`MUTASYON: Bir zombi ${spec.name}'na evrimleşti! (${spec.desc})`, 'danger');
    }

    // =========================================================================
    // Main Simulation Step
    // =========================================================================

    step(dt) {
        this.cameraShake = Math.max(0, this.cameraShake - dt * 24);
        this.screenFlash = Math.max(0, this.screenFlash - dt * 2.2);

        this._updateEffects(dt);

        if (this.phase !== 'outbreak') return;

        this.elapsedTime += dt;

        // Tick spell cooldowns
        for (const k of Object.keys(this.spellCds)) {
            if (this.spellCds[k] > 0) this.spellCds[k] = Math.max(0, this.spellCds[k] - dt);
        }

        // Secondary Surge Wave on Stage 2+ at 24s
        const cfg = this.roguelite.getStageConfig();
        if (cfg.hasSurgeWave && !this._surgeTriggered && this.elapsedTime >= 24 && this.stats.zombies > 0) {
            this._surgeTriggered = true;
            const mods = this.roguelite.mods;
            const diff = this.roguelite.getDifficulty();
            for (const rift of this.outbreakRifts) {
                for (let i = 0; i < 16; i++) {
                    const ang = Math.random() * Math.PI * 2;
                    const d = Math.random() * 24;
                    const k = i < 5 ? AGENT_RUNNER : (i === 15 ? AGENT_BLOATER : AGENT_SHAMBLER);
                    this._spawnZombie(rift.x + Math.cos(ang) * d, rift.y + Math.sin(ang) * d, k, mods, diff);
                }
                this.effects.push({ type: 'ring', x: rift.x, y: rift.y, r: 8, maxR: 110, life: 0.75, maxLife: 0.75, color: '#e04d42' });
            }
            this.audio.play('outbreak');
            this._toast('İKİNCİ DALGA: Karanlık Yarıklardan taze zombiler akıyor!', 'danger');
        }

        // Periodically refresh zombie flow field
        this._flowRebuildTimer += dt;
        if (this._flowRebuildTimer > 2.2) {
            this._flowRebuildTimer = 0;
            this.rebuildNavigation();
        }

        if (this._comboTextCd > 0) this._comboTextCd = Math.max(0, this._comboTextCd - dt);

        this._rebuildSpatialHash();
        this._updateAgents(dt);
        this._updateConvoys(dt);
        this._updateMines(dt);
        this._updateGarrisons(dt);
        this._updateProjectiles(dt);
        this._updateFireZones(dt);
        this._updateDragons(dt);
        this._updateMeteors(dt);

        this._recountStats();
        this._checkOutcome(dt);
    }

    _rebuildSpatialHash() {
        this.bucketHead.fill(-1);
        for (let i = 0; i < this.agentHighWater; i++) {
            if (!this.active[i]) continue;
            const bx = Math.max(0, Math.min(HASH_W - 1, (this.x[i] / HASH_CELL) | 0));
            const by = Math.max(0, Math.min(HASH_H - 1, (this.y[i] / HASH_CELL) | 0));
            const b = by * HASH_W + bx;
            this.nextAgent[i] = this.bucketHead[b];
            this.bucketHead[b] = i;
        }
    }

    _forEachInRadius(wx, wy, rad, cb) {
        const minX = Math.max(0, ((wx - rad) / HASH_CELL) | 0);
        const maxX = Math.min(HASH_W - 1, ((wx + rad) / HASH_CELL) | 0);
        const minY = Math.max(0, ((wy - rad) / HASH_CELL) | 0);
        const maxY = Math.min(HASH_H - 1, ((wy + rad) / HASH_CELL) | 0);
        const r2 = rad * rad;

        for (let by = minY; by <= maxY; by++) {
            const row = by * HASH_W;
            for (let bx = minX; bx <= maxX; bx++) {
                let idx = this.bucketHead[row + bx];
                while (idx !== -1) {
                    const dx = this.x[idx] - wx;
                    const dy = this.y[idx] - wy;
                    const d2 = dx * dx + dy * dy;
                    if (d2 <= r2) {
                        if (cb(idx, dx, dy, d2) === false) return;
                    }
                    idx = this.nextAgent[idx];
                }
            }
        }
    }

    _updateAgents(dt) {
        const mods = this.roguelite.mods;
        const diff = this.roguelite.getDifficulty();
        const nav = this.nav;
        let wallBreached = false;

        for (let i = 0; i < this.agentHighWater; i++) {
            if (!this.active[i]) continue;

            if (this.flashTimer[i] > 0) this.flashTimer[i] = Math.max(0, this.flashTimer[i] - dt);
            if (this.attackCd[i] > 0) this.attackCd[i] = Math.max(0, this.attackCd[i] - dt);
            if (this.slowTimer[i] > 0) this.slowTimer[i] = Math.max(0, this.slowTimer[i] - dt);
            if (this.freezeTimer[i] > 0) {
                this.freezeTimer[i] = Math.max(0, this.freezeTimer[i] - dt);
                continue;
            }

            const k = this.kind[i];
            const ax = this.x[i];
            const ay = this.y[i];

            // =========================================================
            // A. CIVILIANS
            // =========================================================
            if (k === AGENT_CIVILIAN) {
                let insideSanctuary = null;
                for (let s = 0; s < this.sanctuaries.length; s++) {
                    const sanc = this.sanctuaries[s];
                    if (this.isPointInSanctuary(ax, ay, sanc)) {
                        insideSanctuary = sanc;
                        break;
                    }
                }
                if (insideSanctuary) {
                    this.substate[i] = CIV_SHELTERED;
                } else if (this.substate[i] === CIV_SHELTERED) {
                    this.substate[i] = CIV_PANIC;
                }

                let fleeX = 0, fleeY = 0, sepX = 0, sepY = 0;
                let nearZombie = false;
                const senseRad = this.substate[i] === CIV_CALM ? 96 : 62;

                this._forEachInRadius(ax, ay, senseRad, (j, dx, dy, d2) => {
                    if (j === i) return;
                    if (isZombieKind(this.kind[j])) {
                        nearZombie = true;
                        const inv = 1 / (Math.sqrt(d2) + 0.1);
                        fleeX -= dx * inv;
                        fleeY -= dy * inv;
                    } else if (d2 < 36) {
                        const inv = 1 / (Math.sqrt(d2) + 0.5);
                        sepX -= dx * inv;
                        sepY -= dy * inv;
                    }
                });

                if (nearZombie && this.substate[i] === CIV_CALM) {
                    this.substate[i] = CIV_PANIC;
                }
                if (this.elapsedTime > 7.5 && this.substate[i] === CIV_CALM && Math.random() < dt * 0.38) {
                    this.substate[i] = CIV_PANIC;
                }

                let desiredX = 0, desiredY = 0;
                let spd = this.speed[i];

                if (this.substate[i] === CIV_SHELTERED && insideSanctuary) {
                    desiredX = (insideSanctuary.x - ax) * 0.03 + sepX * 0.9 + fleeX * 1.4;
                    desiredY = (insideSanctuary.y - ay) * 0.03 + sepY * 0.9 + fleeY * 1.4;
                    spd *= 0.45;
                } else if (this.substate[i] === CIV_PANIC) {
                    const gx = Math.max(0, Math.min(GRID_W - 1, (ax / GRID_CELL) | 0));
                    const gy = Math.max(0, Math.min(GRID_H - 1, (ay / GRID_CELL) | 0));
                    const gid = gy * GRID_W + gx;
                    desiredX = nav.evacDirX[gid] * 1.65 + fleeX * 1.15 + sepX * 0.45;
                    desiredY = nav.evacDirY[gid] * 1.65 + fleeY * 1.15 + sepY * 0.45;
                    spd *= 1.4;
                } else {
                    if (Math.random() < dt * 0.7) {
                        const ang = Math.random() * Math.PI * 2;
                        this.vx[i] = Math.cos(ang) * 10;
                        this.vy[i] = Math.sin(ang) * 10;
                    }
                    desiredX = this.vx[i] * 0.1 + sepX * 0.4;
                    desiredY = this.vy[i] * 0.1 + sepY * 0.4;
                    spd *= 0.42;
                }

                const len = Math.hypot(desiredX, desiredY);
                if (len > 0.01) {
                    const nx = ax + (desiredX / len) * spd * dt;
                    const ny = ay + (desiredY / len) * spd * dt;
                    if (nav.isWalkableForCivilian(nx, ny)) {
                        this.x[i] = nx; this.y[i] = ny;
                    } else if (nav.isWalkableForCivilian(nx, ay)) {
                        this.x[i] = nx;
                    } else if (nav.isWalkableForCivilian(ax, ny)) {
                        this.y[i] = ny;
                    }
                }
                continue;
            }

            // =========================================================
            // B. KNIGHTS
            // =========================================================
            if (k === AGENT_KNIGHT) {
                const sq = this.knightSquads.find(s => s.id === this.squadId[i]);
                if (!sq) continue;

                const regen = mods.knightHpMult > 1.0 ? 8.5 : 3.0;
                this.hp[i] = Math.min(this.maxHp[i], this.hp[i] + regen * dt);

                let targetIdx = -1, bestD2 = 125 * 125;
                let sepX = 0, sepY = 0;

                this._forEachInRadius(ax, ay, 115, (j, dx, dy, d2) => {
                    if (j === i) return;
                    const jk = this.kind[j];
                    if (isZombieKind(jk)) {
                        if (d2 < bestD2) { bestD2 = d2; targetIdx = j; }
                    } else if (jk === AGENT_KNIGHT && d2 < 80) {
                        const inv = 1 / (Math.sqrt(d2) + 0.5);
                        sepX -= dx * inv;
                        sepY -= dy * inv;
                    }
                });

                let moveX = 0, moveY = 0;
                if (targetIdx !== -1) {
                    const dx = this.x[targetIdx] - ax;
                    const dy = this.y[targetIdx] - ay;
                    const dist = Math.hypot(dx, dy);
                    if (dist < 13) {
                        if (this.attackCd[i] <= 0) {
                            this.attackCd[i] = 0.52;
                            this._damageZombie(targetIdx, 38 * mods.knightDamageMult, false);
                            this.effects.push({ type: 'slash', x: this.x[targetIdx], y: this.y[targetIdx], r: 3, maxR: 13, life: 0.16, maxLife: 0.16, color: '#8ab4ff' });
                        }
                    } else {
                        moveX = dx / dist + sepX * 0.4;
                        moveY = dy / dist + sepY * 0.4;
                    }
                } else {
                    const dx = sq.rallyX - ax;
                    const dy = sq.rallyY - ay;
                    const dist = Math.hypot(dx, dy);
                    if (dist > 14) {
                        moveX = dx / dist + sepX * 0.5;
                        moveY = dy / dist + sepY * 0.5;
                    } else {
                        moveX = sepX * 0.5;
                        moveY = sepY * 0.5;
                    }
                }

                const len = Math.hypot(moveX, moveY);
                if (len > 0.02) {
                    const spd = this.speed[i];
                    const nx = ax + (moveX / len) * spd * dt;
                    const ny = ay + (moveY / len) * spd * dt;
                    if (nav.isWalkableForCivilian(nx, ny)) {
                        this.x[i] = nx; this.y[i] = ny;
                    } else if (nav.isWalkableForCivilian(nx, ay)) {
                        this.x[i] = nx;
                    } else if (nav.isWalkableForCivilian(ax, ny)) {
                        this.y[i] = ny;
                    }
                }
                continue;
            }

            // =========================================================
            // C. ZOMBIES & ORGANIC MUTATIONS
            // =========================================================
            if ((k === AGENT_NECROMANCER || k === AGENT_MUTANT_BROOD) && this.attackCd[i] <= 0) {
                this.attackCd[i] = k === AGENT_MUTANT_BROOD ? 4.8 : 6.8;
                const count = k === AGENT_MUTANT_BROOD ? 3 : 2;
                for (let n = 0; n < count; n++) {
                    const sx = ax + (Math.random() - 0.5) * 24;
                    const sy = ay + (Math.random() - 0.5) * 24;
                    if (nav.isWalkableForZombie(sx, sy)) {
                        this._spawnZombie(sx, sy, (k === AGENT_MUTANT_BROOD && n === 0) ? AGENT_RUNNER : AGENT_SHAMBLER, mods, diff);
                    }
                }
                this.effects.push({
                    type: 'ring', x: ax, y: ay, r: 5,
                    maxR: k === AGENT_MUTANT_BROOD ? 38 : 26,
                    life: 0.45, maxLife: 0.45,
                    color: k === AGENT_MUTANT_BROOD ? '#a3e635' : '#d47bf5'
                });
            }

            let chaseIdx = -1, bestPreyD2 = 96 * 96;
            let sepX = 0, sepY = 0;
            let nearbyUndead = 0;

            this._forEachInRadius(ax, ay, 96, (j, dx, dy, d2) => {
                if (j === i) return;
                const jk = this.kind[j];
                if (jk === AGENT_CIVILIAN) {
                    if (d2 < 48) {
                        const resist = k === AGENT_MUTANT_STALKER ? mods.infectionResist * 0.45 : mods.infectionResist;
                        if (Math.random() > resist) {
                            const turnRunner = Math.random() < (k === AGENT_MUTANT_STALKER ? 0.35 : 0.14);
                            this.kind[j] = turnRunner ? AGENT_RUNNER : AGENT_SHAMBLER;
                            const stageBoost = (1 + (this.roguelite.stage - 1) * 0.14) * diff.zombieHpMult;
                            this.hp[j] = (turnRunner ? 34 : 48) * stageBoost;
                            this.maxHp[j] = this.hp[j];
                            this.speed[j] = (turnRunner ? 54 : 36) * mods.zombieSpeedMult * diff.zombieSpeedMult;
                            this.radius[j] = turnRunner ? 2.7 : 3.0;
                            this.flashTimer[j] = 0.4;
                            this.mutationProg[j] = 0;
                            this.stats.civsLost++;
                            this.audio.play('infect');
                            this.effects.push({ type: 'infect', x: this.x[j], y: this.y[j], r: 2, maxR: 12, life: 0.28, maxLife: 0.28, color: '#e04d42' });

                            // Feeding accelerates Stalker mutation!
                            this._addMutation(i, 38, AGENT_MUTANT_STALKER);
                        }
                    } else if (d2 < bestPreyD2) {
                        bestPreyD2 = d2;
                        chaseIdx = j;
                    }
                } else if (jk === AGENT_KNIGHT) {
                    if (d2 < 72 && this.attackCd[i] <= 0) {
                        this.attackCd[i] = 0.7;
                        const dmg = k === AGENT_MUTANT_JUGGERNAUT ? 42 : (isMutantKind(k) ? 28 : (k === AGENT_BRUTE ? 26 : 11));
                        this.hp[j] -= dmg;
                        this.flashTimer[j] = 0.18;
                        if (this.hp[j] <= 0) this.active[j] = 0;
                    } else if (d2 < bestPreyD2) {
                        bestPreyD2 = d2;
                        chaseIdx = j;
                    }
                } else if (d2 < 44) {
                    nearbyUndead++;
                    const inv = 1 / (Math.sqrt(d2) + 0.5);
                    sepX -= dx * inv;
                    sepY -= dy * inv;
                }
            });

            // Dense crowd dark miasma slowly triggers Broodmother mutation
            if (nearbyUndead >= 6 && !isMutantKind(k)) {
                this._addMutation(i, 3.8 * dt, AGENT_MUTANT_BROOD);
            }

            let dirX = 0, dirY = 0;
            if (chaseIdx !== -1) {
                const dx = this.x[chaseIdx] - ax;
                const dy = this.y[chaseIdx] - ay;
                const d = Math.hypot(dx, dy) + 0.01;
                dirX = dx / d + sepX * 0.35;
                dirY = dy / d + sepY * 0.35;
            } else {
                const gx = Math.max(0, Math.min(GRID_W - 1, (ax / GRID_CELL) | 0));
                const gy = Math.max(0, Math.min(GRID_H - 1, (ay / GRID_CELL) | 0));
                const gid = gy * GRID_W + gx;
                dirX = nav.zombieDirX[gid] + sepX * 0.45;
                dirY = nav.zombieDirY[gid] + sepY * 0.45;
            }

            const len = Math.hypot(dirX, dirY);
            if (len > 0.01) {
                const slowMult = this.slowTimer[i] > 0 ? (k === AGENT_MUTANT_BROOD ? 0.74 : 0.46) : 1.0;
                const spd = this.speed[i] * slowMult;
                const nx = ax + (dirX / len) * spd * dt;
                const ny = ay + (dirY / len) * spd * dt;

                if (nav.isWalkableForZombie(nx, ny)) {
                    this.x[i] = nx; this.y[i] = ny;
                } else {
                    const wallIdx = nav.getWallIndexAt(nx, ny);
                    if (wallIdx !== -1 && this.walls[wallIdx] && this.walls[wallIdx].hp > 0) {
                        const wall = this.walls[wallIdx];
                        if (this.attackCd[i] <= 0) {
                            this.attackCd[i] = 0.65;
                            const bashDmg = k === AGENT_MUTANT_JUGGERNAUT ? 88 : (isMutantKind(k) ? 45 : (k === AGENT_BRUTE ? 48 : 14));
                            wall.hp -= bashDmg;
                            if (mods.wallThorns > 0) this._damageZombie(i, mods.wallThorns, false);

                            // Repeated wall bashing mutates zombie into Armored Juggernaut!
                            this._addMutation(i, 20, AGENT_MUTANT_JUGGERNAUT);

                            if (wall.hp <= 0) {
                                wall.hp = 0;
                                wallBreached = true;
                                this.audio.play('breach');
                                this.cameraShake = Math.max(this.cameraShake, 6);
                                const mx = (wall.x1 + wall.x2) * 0.5;
                                const my = (wall.y1 + wall.y2) * 0.5;
                                this.effects.push({ type: 'ring', x: mx, y: my, r: 6, maxR: 42, life: 0.45, maxLife: 0.45, color: '#e87e38' });
                                this._toast(wall.isGate ? 'Bir Kutsal Kapı yıkıldı!' : 'Bir Rünik Duvar yarıldı!', 'danger');
                            }
                        }
                    } else if (nav.isWalkableForZombie(nx, ay)) {
                        this.x[i] = nx;
                    } else if (nav.isWalkableForZombie(ax, ny)) {
                        this.y[i] = ny;
                    }
                }
            }
        }

        if (wallBreached) {
            this.walls = this.walls.filter(w => w.hp > 0);
            this.rebuildNavigation();
        }
    }

    // =========================================================================
    // Armored Evacuation Convoys & Runic Mines
    // =========================================================================

    _updateConvoys(dt) {
        const nav = this.nav;
        const mods = this.roguelite.mods;
        const baseSpd = 64 * mods.convoySpeedMult;

        for (let ci = this.convoys.length - 1; ci >= 0; ci--) {
            const c = this.convoys[ci];

            // Passive repair inside/near sanctuaries
            for (const s of this.sanctuaries) {
                if (this.isPointInSanctuary(c.x, c.y, s, 24)) {
                    c.hp = Math.min(c.maxHp, c.hp + 25 * dt);
                }
            }

            // Pick up nearby roaming civilians if capacity remains
            if (c.passengers < c.capacity) {
                this._forEachInRadius(c.x, c.y, 28, (j) => {
                    if (c.passengers >= c.capacity) return false;
                    if (this.kind[j] === AGENT_CIVILIAN && this.substate[j] !== CIV_SHELTERED) {
                        this.active[j] = 0;
                        c.passengers++;
                        this.effects.push({ type: 'ring', x: this.x[j], y: this.y[j], r: 2, maxR: 10, life: 0.22, maxLife: 0.22, color: '#67c7e2' });
                    }
                });
            }

            // Armored trample vs nearby zombies
            this._forEachInRadius(c.x, c.y, 18, (j, dx, dy, d2) => {
                const jk = this.kind[j];
                if (isZombieKind(jk)) {
                    const d = Math.sqrt(d2) + 0.1;
                    if (!isMutantKind(jk)) {
                        const nx = this.x[j] + (dx / d) * 14;
                        const ny = this.y[j] + (dy / d) * 14;
                        if (nav.isWalkableForZombie(nx, ny)) { this.x[j] = nx; this.y[j] = ny; }
                    }
                    this._damageZombie(j, 24 * dt, false);
                    c.hp -= (isMutantKind(jk) ? 28 : 7) * dt;
                }
            });

            if (c.hp <= 0) {
                // Convoy destroyed: release remaining passengers back into street panicked!
                this._releaseConvoyPassengers(c, CIV_PANIC);
                this.effects.push({ type: 'explosion', x: c.x, y: c.y, r: 6, maxR: 38, life: 0.4, maxLife: 0.4, color: '#e04d42' });
                this.audio.play('breach');
                this._toast('Bir Tahliye Konvoyu yok edildi!', 'danger');
                this.convoys.splice(ci, 1);
                continue;
            }

            // Check if arriving at Sanctuary with passengers
            if (c.passengers > 0) {
                for (const s of this.sanctuaries) {
                    if (this.isPointInSanctuary(c.x, c.y, s)) {
                        const delivered = c.passengers;
                        this._releaseConvoyPassengers(c, CIV_SHELTERED, c.x, c.y);
                        const reward = delivered * 3;
                        this.gold += reward;
                        c.rescuedTotal += delivered;
                        c.state = 'seek';
                        c.rallyX = null;
                        c.rallyY = null;
                        this.audio.play('relic');
                        this._floatText(c.x, c.y - 16, `+${reward}◆ (${delivered} kurtarıldı!)`, '#52c48a');
                        break;
                    }
                }
            }

            // Decide movement state
            if (c.passengers >= c.capacity) {
                c.state = 'return';
            }

            let dirX = 0, dirY = 0;
            if (c.state === 'return') {
                const gx = Math.max(0, Math.min(GRID_W - 1, (c.x / GRID_CELL) | 0));
                const gy = Math.max(0, Math.min(GRID_H - 1, (c.y / GRID_CELL) | 0));
                const gid = gy * GRID_W + gx;
                dirX = nav.evacDirX[gid];
                dirY = nav.evacDirY[gid];
            } else if (c.rallyX !== null) {
                const dx = c.rallyX - c.x, dy = c.rallyY - c.y;
                const d = Math.hypot(dx, dy);
                if (d < 22) {
                    c.rallyX = null; c.rallyY = null;
                    if (c.passengers > 0) c.state = 'return';
                } else {
                    dirX = dx / d; dirY = dy / d;
                }
            } else {
                // Seek nearest un-sheltered civilian!
                let bestX = null, bestY = null, bestD2 = Infinity;
                const stride = this.agentHighWater > 1200 ? 3 : 1;
                for (let j = 0; j < this.agentHighWater; j += stride) {
                    if (!this.active[j] || this.kind[j] !== AGENT_CIVILIAN || this.substate[j] === CIV_SHELTERED) continue;
                    const d2 = (this.x[j] - c.x) ** 2 + (this.y[j] - c.y) ** 2;
                    if (d2 < bestD2) { bestD2 = d2; bestX = this.x[j]; bestY = this.y[j]; }
                }
                if (bestX !== null) {
                    const d = Math.sqrt(bestD2) + 0.1;
                    dirX = (bestX - c.x) / d;
                    dirY = (bestY - c.y) / d;
                } else if (c.passengers > 0) {
                    c.state = 'return';
                }
            }

            const len = Math.hypot(dirX, dirY);
            if (len > 0.01) {
                const vx = (dirX / len) * baseSpd;
                const vy = (dirY / len) * baseSpd;
                const nx = c.x + vx * dt;
                const ny = c.y + vy * dt;
                if (nav.isWalkableForCivilian(nx, ny)) {
                    c.x = nx; c.y = ny; c.angle = Math.atan2(vy, vx);
                } else if (nav.isWalkableForCivilian(nx, c.y)) {
                    c.x = nx; c.angle = Math.atan2(0, vx);
                } else if (nav.isWalkableForCivilian(c.x, ny)) {
                    c.y = ny; c.angle = Math.atan2(vy, 0);
                } else if (c.passengers > 0) {
                    // Fallback: switch to evac flow field if stuck behind building
                    c.state = 'return';
                }
            }
        }
    }

    _releaseConvoyPassengers(convoy, substate, cx = convoy.x, cy = convoy.y) {
        const count = convoy.passengers;
        convoy.passengers = 0;
        for (let k = 0; k < count; k++) {
            const idx = this._allocAgent();
            if (idx === -1) break;
            const ang = Math.random() * Math.PI * 2;
            const dist = Math.random() * 24;
            this.active[idx] = 1;
            this.kind[idx] = AGENT_CIVILIAN;
            this.substate[idx] = substate;
            this.x[idx] = cx + Math.cos(ang) * dist;
            this.y[idx] = cy + Math.sin(ang) * dist;
            this.vx[idx] = 0;
            this.vy[idx] = 0;
            this.hp[idx] = 20;
            this.maxHp[idx] = 20;
            this.speed[idx] = (25 + Math.random() * 7) * this.roguelite.mods.civSpeedMult;
            this.radius[idx] = 2.6;
            this.slowTimer[idx] = 0;
            this.freezeTimer[idx] = 0;
            this.attackCd[idx] = 0;
            this.flashTimer[idx] = 0.25;
            this.squadId[idx] = -1;
        }
    }

    _updateMines(dt) {
        for (let i = this.mines.length - 1; i >= 0; i--) {
            const m = this.mines[i];
            let zCount = 0;
            let mutantNear = false;
            this._forEachInRadius(m.x, m.y, 26, (j) => {
                const jk = this.kind[j];
                if (isZombieKind(jk)) {
                    zCount++;
                    if (isMutantKind(jk)) mutantNear = true;
                }
            });

            if (zCount >= 3 || mutantNear) {
                // DETONATE RUNIC MINE!
                this.audio.play('meteor');
                this.cameraShake = Math.max(this.cameraShake, 10);
                this.effects.push({ type: 'explosion', x: m.x, y: m.y, r: 8, maxR: m.radius, life: 0.45, maxLife: 0.45, color: '#ff8a3d' });
                this.fireZones.push({ x: m.x, y: m.y, radius: m.radius * 0.65, life: 2.6, maxLife: 2.6, dps: 24, tickCd: 0.25 });

                this._forEachInRadius(m.x, m.y, m.radius, (j) => {
                    if (isZombieKind(this.kind[j])) {
                        this._damageZombie(j, m.damage, false);
                    }
                });
                this.mines.splice(i, 1);
            }
        }
    }

    // =========================================================================
    // Garrisons (Archer, Fire, Frost, Lightning, Trebuchet + Elemental Combos!)
    // =========================================================================

    _updateGarrisons(dt) {
        const mods = this.roguelite.mods;

        for (const gar of this.garrisons) {
            const spec = GARRISON_SPECS[gar.type];
            const b = gar.building;
            const role = BUILDING_ROLES[b.role] || BUILDING_ROLES.standard;
            const up = gar.level > 1 ? GARRISON_UPGRADES[gar.level] : null;

            if (role.healAura > 0) {
                for (const w of this.walls) {
                    const mx = (w.x1 + w.x2) * 0.5;
                    const my = (w.y1 + w.y2) * 0.5;
                    if (Math.hypot(mx - b.cx, my - b.cy) < 175) {
                        w.hp = Math.min(w.maxHp, w.hp + role.healAura * dt);
                    }
                }
                for (const c of this.convoys) {
                    if (Math.hypot(c.x - b.cx, c.y - b.cy) < 175) {
                        c.hp = Math.min(c.maxHp, c.hp + role.healAura * dt);
                    }
                }
            }

            gar.cd -= dt;
            if (gar.cd > 0) continue;

            const preferredMatch = !role.preferred || role.preferred.includes(gar.type);
            let range = spec.range * (preferredMatch ? role.rangeMult : 1.0) * (up ? up.rangeMult : 1.0);
            let dmg = spec.damage * mods.globalDamageMult * (preferredMatch ? role.damageMult : 1.0) * (up ? up.dmgMult : 1.0);
            let rate = spec.fireRate * role.fireRateMult * mods.globalRateMult * (up ? up.rateMult : 1.0);
            let splash = spec.splash;

            if (gar.type === 'archer') {
                range += mods.archerRange;
                dmg *= mods.archerDamageMult;
                rate *= mods.archerRateMult;
            } else if (gar.type === 'fire_mage') {
                dmg *= mods.fireDamageMult;
                splash *= mods.fireSplashMult;
            } else if (gar.type === 'frost_mage') {
                range += mods.frostAreaBonus * 0.5;
                splash += mods.frostAreaBonus * 0.45;
            } else if (gar.type === 'lightning') {
                dmg *= mods.lightningDamageMult;
            }

            let best1 = -1, bestS1 = Infinity;
            let best2 = -1, bestS2 = Infinity;

            this._forEachInRadius(b.cx, b.cy, range, (j, dx, dy, d2) => {
                const jk = this.kind[j];
                if (isZombieKind(jk)) {
                    let score = d2;
                    if (isMutantKind(jk)) score *= 0.42;
                    else if (jk === AGENT_BRUTE || jk === AGENT_NECROMANCER || jk === AGENT_BLOATER) score *= 0.65;

                    if (score < bestS1) {
                        bestS2 = bestS1; best2 = best1;
                        bestS1 = score; best1 = j;
                    } else if (score < bestS2) {
                        bestS2 = score; best2 = j;
                    }
                }
            });

            if (best1 !== -1) {
                gar.cd = 1 / rate;
                gar.shotCount = (gar.shotCount || 0) + 1;

                // Instant Hitscan Lightning Tower + SUPERCONDUCT Combo!
                if (gar.type === 'lightning') {
                    const maxHops = gar.level >= 3 ? 6 : (gar.level === 2 ? 4 : spec.chains);
                    this._fireLightningTower(b.cx, b.cy, best1, dmg, maxHops, gar.level >= 3, role.goldOnKill || 0, gar);
                    continue;
                }

                const targets = [best1];
                if (gar.type === 'archer' && gar.level >= 3 && best2 !== -1) {
                    targets.push(best2);
                }

                const freezeProc = gar.type === 'frost_mage' && gar.level >= 3 && (gar.shotCount % 3 === 0);
                const leavesFire = gar.type === 'fire_mage' && (gar.level >= 3 || mods.fireLeavesGround);
                const isClusterTreb = gar.type === 'trebuchet' && gar.level >= 3;

                for (const tid of targets) {
                    const tx = this.x[tid];
                    const ty = this.y[tid];
                    const dx = tx - b.cx;
                    const dy = ty - b.cy;
                    const dist = Math.hypot(dx, dy) + 0.01;
                    this.projectiles.push({
                        x: b.cx, y: b.cy,
                        prevX: b.cx, prevY: b.cy,
                        vx: (dx / dist) * spec.projSpeed,
                        vy: (dy / dist) * spec.projSpeed,
                        life: dist / spec.projSpeed + 0.04,
                        damage: dmg,
                        splash,
                        slow: spec.slow,
                        slowDur: (spec.slowDuration || 0) + mods.frostDurationBonus,
                        freezeDur: freezeProc ? 2.2 : 0,
                        leavesFire,
                        isClusterTreb,
                        color: spec.projColor,
                        type: gar.type,
                        goldOnKill: role.goldOnKill || 0,
                        garrison: gar
                    });
                }

                if (gar.type === 'archer') this.audio.play('arrow');
            }
        }
    }

    _fireLightningTower(ox, oy, firstIdx, dmg, maxHops, masterShock, goldOnKill, garrison) {
        const mods = this.roguelite.mods;
        const hitSet = new Set();
        let currX = ox, currY = oy;
        let currIdx = firstIdx;
        let superConducted = false;
        let totalHops = maxHops;

        for (let hop = 0; hop < totalHops && currIdx !== -1; hop++) {
            hitSet.add(currIdx);
            const tx = this.x[currIdx], ty = this.y[currIdx];

            // SUPERCONDUCT COMBO: Lightning hitting Slowed/Frozen zombie!
            const isChilled = this.slowTimer[currIdx] > 0 || this.freezeTimer[currIdx] > 0;
            let hitDmg = dmg * Math.pow(0.88, hop);
            if (isChilled) {
                hitDmg *= (1 + 0.65 * mods.comboDamageMult);
                if (!superConducted) {
                    superConducted = true;
                    totalHops += 2; // Bonus chain jumps!
                    this.effects.push({ type: 'ring', x: tx, y: ty, r: 5, maxR: 46, life: 0.35, maxLife: 0.35, color: '#a5f3fc' });
                    if (this._comboTextCd <= 0) {
                        this._comboTextCd = 0.7;
                        this._floatText(tx, ty - 14, '⚡ İLETKENLİK KOMBO!', '#a5f3fc');
                    }
                }
            }

            this.effects.push({
                type: 'bolt', x: currX, y: currY, x2: tx, y2: ty,
                life: 0.22, maxLife: 0.22,
                color: isChilled ? '#ffffff' : '#73d0ff'
            });

            if (masterShock && !isMutantKind(this.kind[currIdx])) {
                this.freezeTimer[currIdx] = Math.max(this.freezeTimer[currIdx], 0.85);
            }

            const killed = this._damageZombie(currIdx, hitDmg, false);
            if (killed && goldOnKill) this.gold += goldOnKill;
            if (killed && garrison) garrison.kills++;

            currX = tx; currY = ty;
            // Find next unhit zombie within 88m
            let nextIdx = -1, bestD2 = 88 * 88;
            this._forEachInRadius(currX, currY, 88, (j, dx, dy, d2) => {
                if (hitSet.has(j) || !isZombieKind(this.kind[j])) return;
                if (d2 < bestD2) { bestD2 = d2; nextIdx = j; }
            });
            currIdx = nextIdx;
        }
        this.audio.play('frost');
    }

    _updateProjectiles(dt) {
        const mods = this.roguelite.mods;
        const diff = this.roguelite.getDifficulty();

        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const p = this.projectiles[i];
            p.prevX = p.x;
            p.prevY = p.y;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.life -= dt;

            if (p.life <= 0) {
                if (p.splash > 0) {
                    let triggeredThermalCombo = false;
                    const hitPoints = p.isClusterTreb
                        ? [[p.x, p.y], [p.x + 34, p.y - 22], [p.x - 32, p.y + 26]]
                        : [[p.x, p.y]];

                    for (const [hx, hy] of hitPoints) {
                        this._forEachInRadius(hx, hy, p.splash, (j) => {
                            const jk = this.kind[j];
                            if (isZombieKind(jk)) {
                                if (p.slow > 0) this.slowTimer[j] = Math.max(this.slowTimer[j], p.slowDur);
                                if (p.freezeDur > 0 && jk !== AGENT_MUTANT_BROOD) {
                                    this.freezeTimer[j] = Math.max(this.freezeTimer[j], isMutantKind(jk) ? p.freezeDur * 0.45 : p.freezeDur);
                                }
                                let dmg = p.damage;
                                // Trebuchet siege bonus vs Mutants & Brutes!
                                if (p.type === 'trebuchet' && (isMutantKind(jk) || jk === AGENT_BRUTE)) {
                                    dmg *= 1.55;
                                }
                                // THERMAL SHATTER COMBO: Fire hitting Frozen/Slowed!
                                if (p.type === 'fire_mage' && (this.slowTimer[j] > 0 || this.freezeTimer[j] > 0)) {
                                    dmg += 42 * mods.comboDamageMult;
                                    triggeredThermalCombo = true;
                                }
                                const killed = this._damageZombie(j, dmg, true);
                                if (killed && p.goldOnKill) this.gold += p.goldOnKill;
                                if (killed && p.garrison) p.garrison.kills++;
                            } else if (diff.friendlyFire && p.type === 'fire_mage' && jk === AGENT_CIVILIAN) {
                                if (Math.random() < 0.25) {
                                    this.active[j] = 0;
                                    this.stats.civsLost++;
                                }
                            }
                        });

                        if (p.type === 'fire_mage') {
                            this.audio.play('fireball');
                            this.effects.push({ type: 'explosion', x: hx, y: hy, r: 5, maxR: p.splash, life: 0.32, maxLife: 0.32, color: '#ff8a3d' });
                            if (p.leavesFire) {
                                this.fireZones.push({ x: hx, y: hy, radius: p.splash * 0.85, life: 3.6, maxLife: 3.6, dps: 28, tickCd: 0.2 });
                            }
                        } else if (p.type === 'frost_mage') {
                            this.audio.play('frost');
                            this.effects.push({ type: 'ring', x: hx, y: hy, r: 5, maxR: p.splash, life: 0.35, maxLife: 0.35, color: '#7ad1ff' });
                        } else if (p.type === 'trebuchet') {
                            this.audio.play('breach');
                            this.cameraShake = Math.max(this.cameraShake, 4.5);
                            this.effects.push({ type: 'explosion', x: hx, y: hy, r: 8, maxR: p.splash, life: 0.42, maxLife: 0.42, color: '#eec56f' });
                        }
                    }

                    if (triggeredThermalCombo) {
                        this.effects.push({ type: 'ring', x: p.x, y: p.y, r: 8, maxR: p.splash * 1.45, life: 0.42, maxLife: 0.42, color: '#9ee6ff' });
                        if (this._comboTextCd <= 0) {
                            this._comboTextCd = 0.7;
                            this._floatText(p.x, p.y - 16, '💥 BUZ KIRILMASI!', '#ffe08a');
                        }
                    }
                } else {
                    let hitIdx = -1, bestD2 = 24 * 24;
                    this._forEachInRadius(p.x, p.y, 24, (j, dx, dy, d2) => {
                        if (isZombieKind(this.kind[j]) && d2 < bestD2) {
                            bestD2 = d2; hitIdx = j;
                        }
                    });
                    if (hitIdx !== -1) {
                        const killed = this._damageZombie(hitIdx, p.damage, true);
                        if (killed && p.goldOnKill) this.gold += p.goldOnKill;
                        if (killed && p.garrison) p.garrison.kills++;
                        if (mods.chainChance > 0 && Math.random() < mods.chainChance) {
                            this._triggerChainLightning(this.x[hitIdx], this.y[hitIdx], p.damage * 0.72, hitIdx);
                        }
                    }
                }
                this.projectiles.splice(i, 1);
            }
        }
    }

    _updateFireZones(dt) {
        for (let i = this.fireZones.length - 1; i >= 0; i--) {
            const fz = this.fireZones[i];
            fz.life -= dt;
            fz.tickCd -= dt;
            if (fz.tickCd <= 0) {
                fz.tickCd = 0.35;
                this._forEachInRadius(fz.x, fz.y, fz.radius, (j) => {
                    if (isZombieKind(this.kind[j])) {
                        this._damageZombie(j, fz.dps * 0.35, false);
                    }
                });
            }
            if (fz.life <= 0) this.fireZones.splice(i, 1);
        }
    }

    _triggerChainLightning(ox, oy, dmg, skipIdx) {
        let hops = 0;
        this._forEachInRadius(ox, oy, 78, (j) => {
            if (j === skipIdx || hops >= 2) return;
            if (isZombieKind(this.kind[j])) {
                hops++;
                this.effects.push({ type: 'bolt', x: ox, y: oy, x2: this.x[j], y2: this.y[j], life: 0.2, maxLife: 0.2, color: '#9ee6ff' });
                this._damageZombie(j, dmg, false);
            }
        });
    }

    _updateDragons(dt) {
        for (let i = this.dragons.length - 1; i >= 0; i--) {
            const d = this.dragons[i];
            d.timeLeft -= dt;
            d.angle += dt * 1.45;
            d.barrageCd -= dt;

            if (d.barrageCd <= 0) {
                d.barrageCd = 0.8;
                let targetX = d.cx, targetY = d.cy, found = false;
                this._forEachInRadius(d.cx, d.cy, d.radius, (j) => {
                    if (isZombieKind(this.kind[j]) && !found) {
                        targetX = this.x[j];
                        targetY = this.y[j];
                        found = true;
                        return false;
                    }
                });

                if (found) {
                    const dx = d.cx + Math.cos(d.angle) * (d.radius * 0.78);
                    const dy = d.cy + Math.sin(d.angle) * (d.radius * 0.78);
                    this.effects.push({ type: 'flame_beam', x: dx, y: dy, x2: targetX, y2: targetY, life: 0.35, maxLife: 0.35, color: '#ff7b29' });
                    this.effects.push({ type: 'explosion', x: targetX, y: targetY, r: 8, maxR: d.splash, life: 0.42, maxLife: 0.42, color: '#ff6b1a' });
                    this.fireZones.push({ x: targetX, y: targetY, radius: d.splash * 0.75, life: 3.2, maxLife: 3.2, dps: 32, tickCd: 0.25 });
                    this.audio.play('fireball');

                    this._forEachInRadius(targetX, targetY, d.splash, (j) => {
                        if (isZombieKind(this.kind[j])) {
                            this._damageZombie(j, d.damage, false);
                        }
                    });
                }
            }

            if (d.timeLeft <= 0) this.dragons.splice(i, 1);
        }
    }

    _updateMeteors(dt) {
        const mods = this.roguelite.mods;
        for (let i = this.meteors.length - 1; i >= 0; i--) {
            const m = this.meteors[i];
            m.delay -= dt;
            if (m.delay <= 0) {
                this.audio.play('meteor');
                this.cameraShake = 22;
                this.screenFlash = 0.55;
                this.effects.push({ type: 'meteor_blast', x: m.x, y: m.y, r: 12, maxR: m.radius, life: 0.85, maxLife: 0.85, color: '#ff9642' });
                this.fireZones.push({ x: m.x, y: m.y, radius: m.radius * 0.6, life: 4.5, maxLife: 4.5, dps: 36, tickCd: 0.25 });

                // Check Bridge Collapse!
                if (m.collapsesBridges) {
                    const collapsed = this.nav.collapseBridgesInRadius(m.x, m.y, m.radius * 0.65);
                    if (collapsed.length > 0) {
                        this.rebuildNavigation();
                        if (this.onMapChanged) this.onMapChanged();
                        // Drown agents standing on the newly collapsed water cells
                        for (let a = 0; a < this.agentHighWater; a++) {
                            if (!this.active[a]) continue;
                            if (this.nav.isWaterAt(this.x[a], this.y[a])) {
                                if (this.kind[a] === AGENT_CIVILIAN) this.stats.civsLost++;
                                else if (isZombieKind(this.kind[a])) this.stats.kills++;
                                this.active[a] = 0;
                            }
                        }
                        this._toast(`${collapsed[0].name} YIKILDI! Geçiş tamamen kapandı!`, 'success');
                    }
                }

                let civCasualties = 0;
                this._forEachInRadius(m.x, m.y, m.radius, (j) => {
                    const jk = this.kind[j];
                    if (isZombieKind(jk)) {
                        this._damageZombie(j, m.damage, false);
                    } else if (jk === AGENT_CIVILIAN && m.hurtsCivs) {
                        if (Math.random() < mods.meteorSafeFactor) {
                            this.active[j] = 0;
                            this.stats.civsLost++;
                            civCasualties++;
                        }
                    }
                });
                if (civCasualties > 0) {
                    this._toast(`Meteor darbesinde ${civCasualties} sivil zarar gördü!`, 'danger');
                }
                this.meteors.splice(i, 1);
            }
        }
    }

    _applyFrostNova(wx, wy, rad, freezeDur, dmg) {
        this._forEachInRadius(wx, wy, rad, (j) => {
            const jk = this.kind[j];
            if (isZombieKind(jk)) {
                const dur = jk === AGENT_MUTANT_BROOD ? freezeDur * 0.35 : (isMutantKind(jk) ? freezeDur * 0.55 : freezeDur);
                this.freezeTimer[j] = Math.max(this.freezeTimer[j], dur);
                this.slowTimer[j] = Math.max(this.slowTimer[j], freezeDur + 3);
                this._damageZombie(j, dmg, false);
            }
        });
    }

    _damageZombie(idx, amount, allowChain) {
        if (!this.active[idx]) return false;
        const mods = this.roguelite.mods;
        const k = this.kind[idx];
        let finalDmg = amount;
        if (this.slowTimer[idx] > 0 || this.freezeTimer[idx] > 0) {
            finalDmg *= (1 + mods.shatterBonus);
        }
        if (isMutantKind(k)) {
            finalDmg *= mods.mutantDamageMult;
        }
        this.hp[idx] -= finalDmg;
        this.flashTimer[idx] = 0.14;

        if (this.hp[idx] <= 0) {
            const zx = this.x[idx];
            const zy = this.y[idx];
            this.active[idx] = 0;
            this.stats.kills++;

            // Bloater or Broodmother toxic burst on death!
            if (k === AGENT_BLOATER || k === AGENT_MUTANT_BROOD) {
                this.effects.push({ type: 'ring', x: zx, y: zy, r: 4, maxR: k === AGENT_MUTANT_BROOD ? 60 : 46, life: 0.45, maxLife: 0.45, color: '#94e645' });
                this.audio.play('breach');
                this._forEachInRadius(zx, zy, 44, (j) => {
                    if (this.kind[j] === AGENT_KNIGHT) {
                        this.hp[j] -= 28;
                        if (this.hp[j] <= 0) this.active[j] = 0;
                    }
                });
                if (k === AGENT_MUTANT_BROOD) {
                    const diff = this.roguelite.getDifficulty();
                    for (let s = 0; s < 2; s++) {
                        const sx = zx + (Math.random() - 0.5) * 20;
                        const sy = zy + (Math.random() - 0.5) * 20;
                        if (this.nav.isWalkableForZombie(sx, sy)) {
                            this._spawnZombie(sx, sy, AGENT_RUNNER, mods, diff);
                        }
                    }
                }
            }

            // Apex Mutant Bounty Reward!
            const mutSpec = MUTANT_SPECS[k];
            if (mutSpec) {
                this.gold += mutSpec.rewardGold;
                this.mana = Math.min(this.maxMana, this.mana + mutSpec.rewardMana);
                this.cameraShake = 11;
                this.effects.push({ type: 'ring', x: zx, y: zy, r: 10, maxR: 92, life: 0.7, maxLife: 0.7, color: '#eec56f' });
                this._floatText(zx, zy, `+${mutSpec.rewardGold}◆ ${mutSpec.name}!`, '#eec56f');
                this.audio.play('relic');
                this._toast(`${mutSpec.name} YOK EDİLDİ! (+${mutSpec.rewardGold}◆, +${mutSpec.rewardMana}✦)`, 'success');
            } else {
                this.mana = Math.min(this.maxMana, this.mana + 1.4 * mods.manaGainMult);
            }

            this._killBountyCounter++;
            if (this._killBountyCounter >= 10) {
                this._killBountyCounter = 0;
                this.gold += mods.goldPer10Kills;
            }
            return true;
        } else {
            // Surviving non-lethal damage accelerates Broodmother (magic-adaptive) mutation!
            this._addMutation(idx, 16, AGENT_MUTANT_BROOD);
        }
        return false;
    }

    _updateEffects(dt) {
        for (let i = this.effects.length - 1; i >= 0; i--) {
            this.effects[i].life -= dt;
            if (this.effects[i].life <= 0) this.effects.splice(i, 1);
        }
        for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
            this.floatingTexts[i].life -= dt;
            this.floatingTexts[i].y -= dt * 22;
            if (this.floatingTexts[i].life <= 0) this.floatingTexts.splice(i, 1);
        }
    }

    _recountStats() {
        let saved = 0, civs = 0, zombies = 0, knights = 0, mutants = 0;
        for (let i = 0; i < this.agentHighWater; i++) {
            if (!this.active[i]) continue;
            const k = this.kind[i];
            if (k === AGENT_CIVILIAN) {
                if (this.substate[i] === CIV_SHELTERED) saved++;
                else civs++;
            } else if (k === AGENT_KNIGHT) {
                knights++;
            } else {
                zombies++;
                if (isMutantKind(k)) mutants++;
            }
        }
        for (const c of this.convoys) {
            saved += c.passengers;
        }
        this.stats.saved = saved;
        this.stats.civs = civs;
        this.stats.zombies = zombies;
        this.stats.knights = knights;
        this.stats.mutants = mutants;
    }

    _checkOutcome(dt) {
        if (this.phase !== 'outbreak') return;
        const livingCivs = this.stats.saved + this.stats.civs;

        if (this.stats.zombies === 0 && this.elapsedTime > 1.0) {
            this._triggerVictory(livingCivs, false);
            return;
        }

        // Check Landlocked Quarantine Victory (e.g., all bridges to an infected island were blown!)
        if (this.stats.zombies > 0 && this.elapsedTime > 4.0) {
            let anyReachable = false;
            for (let i = 0; i < this.agentHighWater; i++) {
                if (!this.active[i] || !isZombieKind(this.kind[i])) continue;
                if (this.nav.isZombieCellReachable(this.x[i], this.y[i])) {
                    anyReachable = true;
                    break;
                }
            }
            if (!anyReachable) {
                this._landlockedTimer += dt;
                if (this._landlockedTimer >= 5.0) {
                    // Quarantine complete!
                    for (let i = 0; i < this.agentHighWater; i++) {
                        if (this.active[i] && isZombieKind(this.kind[i])) {
                            this.active[i] = 0;
                            this.stats.kills++;
                        }
                    }
                    this.stats.zombies = 0;
                    this._toast('KARANTİNA TAMAMLANDI: Adada mahsur kalan tüm zombiler temizlendi!', 'success');
                    this._triggerVictory(livingCivs, true);
                    return;
                }
            } else {
                this._landlockedTimer = 0;
            }
        }

        if (livingCivs === 0 && this.initialCivilians > 0) {
            this.phase = 'defeat';
            this.audio.play('defeat');
            if (this.onOutcome) this.onOutcome(false, 0);
        }
    }

    _triggerVictory(livingCivs, quarantined) {
        this.phase = 'victory';
        this.audio.play('victory');
        const savedRatio = this.initialCivilians > 0 ? livingCivs / this.initialCivilians : 1;
        if (this.onOutcome) this.onOutcome(true, savedRatio, quarantined);
    }

    _toast(msg, kind = 'info') {
        if (this.onToast) this.onToast(msg, kind);
    }

    _floatText(x, y, text, color) {
        this.floatingTexts.push({ x, y, text, color, life: 1.15 });
    }

    _distToSeg(px, py, x1, y1, x2, y2) {
        const dx = x2 - x1, dy = y2 - y1;
        const l2 = dx * dx + dy * dy;
        if (l2 === 0) return Math.hypot(px - x1, py - y1);
        const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
        return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }
}
