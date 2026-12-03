// js/main.js — Application Orchestrator, Tabbed Dock, Convoys, Mines, Talent Tree, Map Editor & Roguelite Loop

import {
    WORLD_W, WORLD_H, BUILDING_ROLES, GARRISON_SPECS, GARRISON_UPGRADES,
    SPELL_SPECS, TOOL_HINTS, COMMANDERS, DIFFICULTIES, META_TALENTS
} from './config.js';
import { AudioEngine } from './audio.js';
import { OFFLINE_PRESETS } from './map/presets.js';
import { searchRealWorldPlaces, loadRealWorldCityMap } from './map/osmLoader.js';
import { NavGrid, simplifyPolygon } from './map/navGrid.js';
import { SimulationEngine } from './sim/engine.js';
import { RogueliteRun } from './sim/roguelite.js';
import { MapCanvasRenderer } from './render/mapCanvas.js';
import { DotsRenderer } from './render/glDots.js';
import { OverlayRenderer } from './render/overlayCanvas.js';

// ============================================================================
// Camera Controller
// ============================================================================
class Camera {
    constructor() {
        this.x = WORLD_W * 0.5;
        this.y = WORLD_H * 0.5;
        this.zoom = 0.85;
        this.targetX = this.x;
        this.targetY = this.y;
        this.targetZoom = this.zoom;
        this.viewW = window.innerWidth;
        this.viewH = window.innerHeight;
        this.minZoom = 0.45;
        this.maxZoom = 3.6;
    }

    fitWorld() {
        const zx = (this.viewW - 40) / WORLD_W;
        const zy = (this.viewH - 160) / WORLD_H;
        const z = Math.max(this.minZoom, Math.min(1.15, Math.min(zx, zy)));
        this.x = this.targetX = WORLD_W * 0.5;
        this.y = this.targetY = WORLD_H * 0.5;
        this.zoom = this.targetZoom = z;
    }

    screenToWorld(sx, sy) {
        return {
            x: (sx - this.viewW * 0.5) / this.zoom + this.x,
            y: (sy - this.viewH * 0.5) / this.zoom + this.y
        };
    }

    worldToScreen(wx, wy) {
        return {
            x: (wx - this.x) * this.zoom + this.viewW * 0.5,
            y: (wy - this.y) * this.zoom + this.viewH * 0.5
        };
    }

    zoomAt(sx, sy, factor) {
        const before = this.screenToWorld(sx, sy);
        this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.targetZoom * factor));
        const afterX = (sx - this.viewW * 0.5) / this.targetZoom + this.targetX;
        const afterY = (sy - this.viewH * 0.5) / this.targetZoom + this.targetY;
        this.targetX += before.x - afterX;
        this.targetY += before.y - afterY;
    }

    update(dt, keys) {
        const panSpeed = (520 / this.zoom) * dt;
        if (keys.has('KeyW') || keys.has('ArrowUp')) this.targetY -= panSpeed;
        if (keys.has('KeyS') || keys.has('ArrowDown')) this.targetY += panSpeed;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) this.targetX -= panSpeed;
        if (keys.has('KeyD') || keys.has('ArrowRight')) this.targetX += panSpeed;

        this.targetX = Math.max(-120, Math.min(WORLD_W + 120, this.targetX));
        this.targetY = Math.max(-120, Math.min(WORLD_H + 120, this.targetY));

        const k = 1 - Math.exp(-16 * dt);
        this.x += (this.targetX - this.x) * k;
        this.y += (this.targetY - this.y) * k;
        this.zoom += (this.targetZoom - this.zoom) * k;
    }
}

// ============================================================================
// Bootstrap Core Systems
// ============================================================================
const audio = new AudioEngine();
const roguelite = new RogueliteRun();
const navGrid = new NavGrid();
const engine = new SimulationEngine(navGrid, audio, roguelite);
const camera = new Camera();

const mapRenderer = new MapCanvasRenderer(document.getElementById('map-canvas'));
const dotsRenderer = new DotsRenderer(document.getElementById('dots-canvas'));
const overlayRenderer = new OverlayRenderer(
    document.getElementById('overlay-canvas'),
    document.getElementById('minimap-canvas')
);

const INFRA_TOOLS = new Set(['sanctuary', 'wall', 'gate', 'mine', 'convoy', 'demolish']);
const TOWER_TOOLS = new Set(['archer', 'fire_mage', 'frost_mage', 'lightning', 'trebuchet', 'knights']);

const uiState = {
    tool: 'select',
    activeTab: 'infra',
    editorMode: false,
    speed: 1,
    paused: false,
    mouseScreen: { x: 0, y: 0 },
    mouseWorld: null,
    hoveredBuilding: null,
    selectedBuilding: null,
    wallDragStart: null,
    wallChain: [],
    sanctuaryDraft: [],
    selectedSquadId: null,
    selectedConvoyId: null,
    currentMapData: null,
    pickedRelicId: null,
    pendingBonusGold: 0
};

const keysDown = new Set();

// ============================================================================
// Toasts & UI Helpers
// ============================================================================
function showToast(msg, kind = 'info') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = msg;
    container.appendChild(el);
    while (container.children.length > 4) container.removeChild(container.firstChild);
    setTimeout(() => {
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.25s ease';
        setTimeout(() => el.remove(), 260);
    }, 3400);
}

engine.onToast = showToast;
engine.onOutcome = (victory, savedRatio, quarantined) => showOutcomeModal(victory, savedRatio, quarantined);
engine.onMapChanged = () => {
    if (uiState.currentMapData) mapRenderer.bakeMap(uiState.currentMapData);
};

function hideUpgradePopover() {
    uiState.selectedBuilding = null;
    document.getElementById('upgrade-popover').classList.add('hidden');
}

function showUpgradePopover(building) {
    if (!building || !building.garrison) {
        hideUpgradePopover();
        return;
    }
    uiState.selectedBuilding = building;
    const gar = building.garrison;
    const spec = GARRISON_SPECS[gar.type];
    const pop = document.getElementById('upgrade-popover');

    document.getElementById('up-name').textContent = gar.level >= 3 ? spec.lv3Name : spec.name;
    document.getElementById('up-level').textContent = `SV.${gar.level}`;

    const upBtn = document.getElementById('btn-do-upgrade');
    if (gar.level >= 3) {
        document.getElementById('up-desc').textContent = `Maksimum Usta Seviye • ${gar.kills} zombi temizledi`;
        upBtn.classList.add('hidden');
    } else {
        const nextCost = engine.getUpgradeCost(gar);
        const nextNote = gar.level === 2
            ? `Sv.3 Usta: ${spec.lv3Name}`
            : `Sv.2: +%40 Hasar, +%14 Menzil, +%18 Hız`;
        document.getElementById('up-desc').textContent = nextNote;
        upBtn.textContent = `Yükselt (${nextCost}◆)`;
        upBtn.classList.remove('hidden');
    }

    const scr = camera.worldToScreen(building.cx, building.cy);
    pop.style.left = `${Math.max(16, Math.min(window.innerWidth - 260, scr.x - 115))}px`;
    pop.style.top = `${Math.max(76, Math.min(window.innerHeight - 210, scr.y - 98))}px`;
    pop.classList.remove('hidden');
}

function setDockTab(tabName) {
    uiState.activeTab = tabName;
    document.querySelectorAll('.dock-tab').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.getElementById('tab-infra').classList.toggle('hidden', tabName !== 'infra');
    document.getElementById('tab-towers').classList.toggle('hidden', tabName !== 'towers');
}

function setTool(toolName) {
    uiState.tool = toolName;
    uiState.wallDragStart = null;
    uiState.wallChain = [];
    uiState.sanctuaryDraft = [];
    hideUpgradePopover();
    if (toolName !== 'select') {
        uiState.selectedSquadId = null;
        uiState.selectedConvoyId = null;
    }

    if (!uiState.editorMode) {
        if (INFRA_TOOLS.has(toolName)) setDockTab('infra');
        else if (TOWER_TOOLS.has(toolName)) setDockTab('towers');
    }

    document.querySelectorAll('.tool-btn').forEach(btn => {
        if (btn.dataset.tool) {
            btn.classList.toggle('active', btn.dataset.tool === toolName);
        }
    });

    const vp = document.getElementById('viewport');
    vp.classList.remove('cursor-crosshair', 'cursor-pointer', 'cursor-grabbing');
    if (toolName !== 'select') vp.classList.add('cursor-crosshair');

    const hint = document.getElementById('action-hint');
    if (TOOL_HINTS[toolName] && toolName !== 'select') {
        hint.textContent = TOOL_HINTS[toolName];
        hint.classList.remove('hidden');
    } else {
        hint.classList.add('hidden');
    }
}

function setEditorMode(enabled) {
    if (enabled && engine.phase === 'outbreak') {
        engine.retryWithSavedPlan();
    }
    uiState.editorMode = enabled;
    document.getElementById('btn-toggle-editor').classList.toggle('active', enabled);
    document.getElementById('bottom-dock').classList.toggle('hidden', enabled);
    document.getElementById('editor-dock').classList.toggle('hidden', !enabled);

    if (enabled) {
        setTool('ed_rift');
        syncPhaseButtons();
        showToast('Senaryo & Harita Editörü açık — Salgın noktaları, binalar, köprüler ve su düzenleyebilirsin!', 'info');
    } else {
        // Reload civilians cleanly around newly edited map
        if (uiState.currentMapData) {
            engine.loadStage(uiState.currentMapData, null);
        }
        setTool('select');
        syncPhaseButtons();
        showToast('Özel senaryo oyuna hazır!', 'success');
    }
}

function renderRelicsStrip() {
    const strip = document.getElementById('relics-strip');
    strip.innerHTML = '';

    const cmd = roguelite.getCommander();
    if (cmd) {
        const chip = document.createElement('div');
        chip.className = 'relic-chip commander-chip';
        chip.title = `${cmd.name}: ${cmd.desc}`;
        chip.innerHTML = `<span class="relic-icon">${cmd.icon}</span><span>${cmd.name}</span>`;
        strip.appendChild(chip);
    }

    for (const r of roguelite.relics) {
        const chip = document.createElement('div');
        chip.className = 'relic-chip';
        chip.title = r.desc;
        chip.innerHTML = `<span class="relic-icon">${r.icon}</span><span>${r.name}</span>`;
        strip.appendChild(chip);
    }
}

function syncPhaseButtons() {
    const startBtn = document.getElementById('btn-start-outbreak');
    const retryBtn = document.getElementById('btn-retry-plan');
    const sandboxBtn = document.getElementById('btn-sandbox-horde');
    const stageLabel = document.getElementById('hud-stage-label');

    const diff = roguelite.getDifficulty();
    const diffTag = diff.id === 'normal' ? '' : ` • ${diff.name.toUpperCase()}`;
    const phaseText = uiState.editorMode ? 'EDİTÖR'
        : engine.phase === 'prep' ? 'HAZIRLIK'
        : engine.phase === 'outbreak' ? 'SALGIN AKTİF'
        : engine.phase === 'victory' ? 'ZAFER' : 'YENİLGİ';
    stageLabel.textContent = `AŞAMA ${roguelite.stage} • ${phaseText}${diffTag}`;

    if (engine.phase === 'prep') {
        startBtn.classList.remove('hidden');
        retryBtn.classList.add('hidden');
    } else {
        startBtn.classList.add('hidden');
        retryBtn.classList.remove('hidden');
    }

    if (diff.sandbox && engine.phase === 'outbreak') sandboxBtn.classList.remove('hidden');
    else sandboxBtn.classList.add('hidden');

    const dragCost = document.getElementById('cost-spell-dragon');
    if (dragCost) dragCost.textContent = `${engine.getSpellManaCost('dragon')}✦`;
    const mineCost = document.getElementById('cost-tool-mine');
    if (mineCost) mineCost.textContent = `${engine.getMineCost()}◆`;
    const shardsEl = document.getElementById('stat-shards');
    if (shardsEl) shardsEl.textContent = roguelite.getSoulShards();
}

// ============================================================================
// Loading Maps & Stages
// ============================================================================
function loadMapAndStartStage(mapData, resetRun = false) {
    if (uiState.editorMode) {
        uiState.editorMode = false;
        document.getElementById('btn-toggle-editor').classList.remove('active');
        document.getElementById('bottom-dock').classList.remove('hidden');
        document.getElementById('editor-dock').classList.add('hidden');
    }
    if (resetRun) {
        roguelite.reset();
        renderRelicsStrip();
    }
    uiState.currentMapData = mapData;
    uiState.speed = 1;
    uiState.paused = false;
    hideUpgradePopover();
    document.querySelectorAll('.speed-group .icon-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('btn-speed-1')?.classList.add('active');
    document.getElementById('hud-city-name').textContent = mapData.name;
    mapRenderer.bakeMap(mapData);
    engine.loadStage(mapData, null);
    camera.fitWorld();
    setTool('select');
    syncPhaseButtons();
    showToast(`${mapData.name} yüklendi — Savunma planını kur!`, 'success');
}

// ============================================================================
// Soul Shard Meta-Progression Talent Tree Modal
// ============================================================================
function renderTalentsModal() {
    const shards = roguelite.getSoulShards();
    document.getElementById('talents-shard-balance').textContent = shards;
    document.getElementById('stat-shards').textContent = shards;

    const grid = document.getElementById('talents-grid');
    grid.innerHTML = '';

    for (const t of META_TALENTS) {
        const rank = roguelite.getTalentRank(t.id);
        const maxed = rank >= t.maxRank;
        const cost = roguelite.getTalentCost(t);

        let pips = '';
        for (let i = 0; i < t.maxRank; i++) {
            pips += `<span class="pip ${i < rank ? 'filled' : ''}"></span>`;
        }

        const card = document.createElement('div');
        card.className = `talent-card ${maxed ? 'maxed' : ''}`;
        card.innerHTML = `
            <div class="talent-top">
                <div class="talent-title-wrap">
                    <span class="talent-icon">${t.icon}</span>
                    <span class="talent-name">${t.name}</span>
                </div>
                <div class="talent-pips">${pips}</div>
            </div>
            <div class="talent-desc">${t.desc}</div>
            <div class="talent-footer">
                <button class="btn-shard" ${maxed || shards < cost ? 'disabled' : ''}>
                    ${maxed ? 'MAKSİMUM' : `Yükselt (${cost}✧)`}
                </button>
            </div>
        `;
        const btn = card.querySelector('.btn-shard');
        btn.addEventListener('click', () => {
            const res = roguelite.buyTalent(t.id);
            if (res.ok) {
                audio.play('relic');
                renderTalentsModal();
                syncPhaseButtons();
                showToast(`${t.name} Seviye ${res.rank} açıldı!`, 'success');
                // If still in Prep, immediately refresh gold/mana/bonuses for current stage
                if (engine.phase === 'prep' && uiState.currentMapData) {
                    const cfg = roguelite.getStageConfig();
                    engine.gold = Math.max(engine.gold, cfg.startingGold);
                    engine.mana = Math.max(engine.mana, cfg.startingMana);
                }
            }
        });
        grid.appendChild(card);
    }
}

// ============================================================================
// Map, Commander & Difficulty Modal
// ============================================================================
function renderMapModalCards() {
    const cmdGrid = document.getElementById('commander-grid');
    cmdGrid.innerHTML = '';
    for (const c of COMMANDERS) {
        const btn = document.createElement('button');
        btn.className = `setup-card ${roguelite.commanderId === c.id ? 'selected' : ''}`;
        btn.innerHTML = `
            <div class="setup-card-top"><span>${c.icon}</span><span class="preset-tag">${c.tag}</span></div>
            <div class="setup-card-name">${c.name}</div>
            <div class="setup-card-desc">${c.desc}</div>
        `;
        btn.addEventListener('click', () => {
            roguelite.setCommander(c.id);
            renderMapModalCards();
            renderRelicsStrip();
        });
        cmdGrid.appendChild(btn);
    }

    const diffGrid = document.getElementById('difficulty-grid');
    diffGrid.innerHTML = '';
    for (const d of Object.values(DIFFICULTIES)) {
        const btn = document.createElement('button');
        btn.className = `diff-pill ${roguelite.difficultyId === d.id ? 'selected' : ''}`;
        btn.innerHTML = `<strong>${d.name}</strong><span>${d.desc}</span>`;
        btn.addEventListener('click', () => {
            roguelite.setDifficulty(d.id);
            renderMapModalCards();
        });
        diffGrid.appendChild(btn);
    }

    const grid = document.getElementById('preset-grid');
    grid.innerHTML = '';
    for (const p of OFFLINE_PRESETS) {
        const rec = roguelite.getCityRecord(p.id);
        const recHtml = rec ? `<span class="preset-record mono">EN İYİ: ${rec.rank} (%${rec.bestPct})</span>` : '';
        const card = document.createElement('button');
        card.className = `preset-card ${uiState.currentMapData?.id === p.id ? 'selected' : ''}`;
        card.innerHTML = `
            <div class="preset-top-row">
                <span class="preset-tag">${p.tag}</span>
                ${recHtml}
            </div>
            <span class="preset-title">${p.name}</span>
            <span class="preset-desc">${p.desc}</span>
        `;
        card.addEventListener('click', () => {
            const data = p.build();
            closeModal('modal-maps');
            loadMapAndStartStage(data, true);
        });
        grid.appendChild(card);
    }
}

function initMapSelectorModal() {
    renderMapModalCards();

    const searchInput = document.getElementById('osm-search-input');
    const searchBtn = document.getElementById('btn-osm-search');
    const statusEl = document.getElementById('osm-status');
    const resultsEl = document.getElementById('osm-results');

    async function runSearch() {
        const q = searchInput.value.trim();
        if (!q) return;
        statusEl.textContent = `"${q}" OpenStreetMap üzerinde aranıyor...`;
        resultsEl.innerHTML = '';
        searchBtn.disabled = true;

        try {
            const places = await searchRealWorldPlaces(q);
            if (places.length === 0) {
                statusEl.textContent = 'Sonuç bulunamadı. Başka bir şehir veya semt adı dene.';
            } else {
                statusEl.textContent = `${places.length} konum bulundu — yüklemek için birine tıkla:`;
                for (const pl of places) {
                    const item = document.createElement('button');
                    item.className = 'osm-result-item';
                    item.innerHTML = `
                        <span class="osm-result-name">${pl.displayName}</span>
                        <span class="osm-result-coords">${pl.lat.toFixed(3)}, ${pl.lon.toFixed(3)}</span>
                    `;
                    item.addEventListener('click', async () => {
                        statusEl.textContent = `${pl.shortName} gerçek binaları ve sokakları indiriliyor (Overpass API)...`;
                        resultsEl.innerHTML = '';
                        try {
                            const mapData = await loadRealWorldCityMap(pl.lat, pl.lon, pl.shortName);
                            statusEl.textContent = '';
                            closeModal('modal-maps');
                            loadMapAndStartStage(mapData, true);
                        } catch (err) {
                            statusEl.textContent = err.message;
                        }
                    });
                    resultsEl.appendChild(item);
                }
            }
        } catch {
            statusEl.textContent = 'Dış ağ bağlantısı kapalı veya erişilemiyor. Aşağıdaki 4 hazır şehirle hemen oynayabilirsin!';
        } finally {
            searchBtn.disabled = false;
        }
    }

    searchBtn.addEventListener('click', runSearch);
    searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') runSearch();
    });
}

// ============================================================================
// Outcome & Roguelite Card Draft Modal
// ============================================================================
function showOutcomeModal(victory, savedRatio, quarantined = false) {
    hideUpgradePopover();
    const { rank, label, bonusGold } = roguelite.computeRank(savedRatio, victory);
    const earnedShards = roguelite.awardRunShards(victory, savedRatio, engine.stats.kills);
    uiState.pendingBonusGold = bonusGold;
    uiState.pickedRelicId = null;

    if (victory && uiState.currentMapData) {
        roguelite.recordVictory(uiState.currentMapData.id, savedRatio, rank, engine.stats.kills);
    }
    syncPhaseButtons();

    const badge = document.getElementById('outcome-rank');
    badge.textContent = rank;
    badge.classList.toggle('defeat', !victory);

    document.getElementById('outcome-title').textContent = victory
        ? (quarantined ? 'KARANTİNA ZAFERİ!' : 'SALGIN BASTIRILDI!')
        : 'ŞEHİR DÜŞTÜ';
    document.getElementById('outcome-subtitle').textContent = victory
        ? `${label} — Aşama ${roguelite.stage} temizlendi. Bir Roguelite Yadigarı seçip sıradaki aşamaya geç!`
        : 'Tüm siviller kaybedildi. Kazandığın Ruh Kristalleri ile Yetenek Ağacını güçlendirebilir veya planını düzenleyebilirsin!';

    document.getElementById('out-saved-pct').textContent = `${Math.round(savedRatio * 100)}%`;
    document.getElementById('out-kills').textContent = engine.stats.kills.toLocaleString('tr-TR');
    document.getElementById('out-shards').textContent = `+${earnedShards}✧`;
    document.getElementById('out-gold-bonus').textContent = `+${bonusGold}◆`;

    const draftSection = document.getElementById('draft-section');
    const nextBtn = document.getElementById('btn-outcome-next');

    if (victory) {
        draftSection.classList.remove('hidden');
        nextBtn.classList.remove('hidden');
        nextBtn.disabled = true;
        nextBtn.textContent = 'Önce 1 Yadigar Seç';

        const cardsEl = document.getElementById('draft-cards');
        cardsEl.innerHTML = '';
        const cards = roguelite.rollDraftCards(3);

        for (const card of cards) {
            const btn = document.createElement('button');
            btn.className = 'relic-card';
            btn.innerHTML = `
                <div class="relic-card-top">
                    <span class="relic-card-icon">${card.icon}</span>
                    <span class="relic-rarity">${card.rarity}</span>
                </div>
                <div class="relic-card-name">${card.name}</div>
                <div class="relic-card-desc">${card.desc}</div>
            `;
            btn.addEventListener('click', () => {
                uiState.pickedRelicId = card.id;
                cardsEl.querySelectorAll('.relic-card').forEach(c => c.classList.remove('picked'));
                btn.classList.add('picked');
                nextBtn.disabled = false;
                nextBtn.textContent = `Aşama ${roguelite.stage + 1}'e Geç →`;
                audio.play('relic');
            });
            cardsEl.appendChild(btn);
        }
    } else {
        draftSection.classList.add('hidden');
        nextBtn.classList.add('hidden');
    }

    openModal('modal-outcome');
}

function openModal(id) {
    if (id === 'modal-maps') renderMapModalCards();
    if (id === 'modal-talents') renderTalentsModal();
    document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
}

// ============================================================================
// Input & Interaction Binding
// ============================================================================
function bindEvents() {
    function handleResize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        camera.viewW = window.innerWidth;
        camera.viewH = window.innerHeight;
        mapRenderer.resize(camera.viewW, camera.viewH, dpr);
        dotsRenderer.resize(camera.viewW, camera.viewH, dpr);
        overlayRenderer.resize(camera.viewW, camera.viewH, dpr);
    }
    window.addEventListener('resize', handleResize);
    handleResize();

    // Dock Tab Switching
    document.querySelectorAll('.dock-tab').forEach(tab => {
        tab.addEventListener('click', () => setDockTab(tab.dataset.tab));
    });

    // Tool buttons (Play & Editor)
    document.querySelectorAll('.tool-btn').forEach(btn => {
        if (!btn.dataset.tool) return;
        btn.addEventListener('click', () => {
            audio.init();
            setTool(btn.dataset.tool);
        });
    });

    // Top bar Talents & Editor buttons
    document.getElementById('btn-open-talents').addEventListener('click', () => openModal('modal-talents'));
    document.getElementById('btn-close-talents').addEventListener('click', () => closeModal('modal-talents'));
    document.getElementById('btn-outcome-talents').addEventListener('click', () => openModal('modal-talents'));

    document.getElementById('btn-toggle-editor').addEventListener('click', () => {
        setEditorMode(!uiState.editorMode);
    });
    document.getElementById('btn-play-custom').addEventListener('click', () => {
        setEditorMode(false);
    });

    // Scenario JSON Modal
    document.getElementById('btn-open-json').addEventListener('click', () => {
        document.getElementById('scenario-json-area').value = engine.exportMapJson();
        openModal('modal-json');
    });
    document.getElementById('btn-close-json').addEventListener('click', () => closeModal('modal-json'));
    document.getElementById('btn-copy-json').addEventListener('click', async () => {
        const txt = document.getElementById('scenario-json-area').value;
        try {
            await navigator.clipboard.writeText(txt);
            showToast('Senaryo JSON panoya kopyalandı!', 'success');
        } catch {
            document.getElementById('scenario-json-area').select();
            showToast('JSON seçildi — Ctrl+C ile kopyalayabilirsin.', 'info');
        }
    });
    document.getElementById('btn-import-json').addEventListener('click', () => {
        try {
            const parsed = engine.importMapJson(document.getElementById('scenario-json-area').value);
            closeModal('modal-json');
            loadMapAndStartStage(parsed, true);
        } catch (err) {
            showToast(err.message, 'danger');
        }
    });

    // Upgrade popover buttons
    document.getElementById('btn-do-upgrade').addEventListener('click', () => {
        if (uiState.selectedBuilding && engine.upgradeGarrison(uiState.selectedBuilding)) {
            showUpgradePopover(uiState.selectedBuilding);
        }
    });
    document.getElementById('btn-do-sell').addEventListener('click', () => {
        if (uiState.selectedBuilding) {
            engine.demolishAt(uiState.selectedBuilding.cx, uiState.selectedBuilding.cy);
            hideUpgradePopover();
        }
    });
    document.getElementById('btn-close-up').addEventListener('click', hideUpgradePopover);

    // Sandbox spawn horde button
    document.getElementById('btn-sandbox-horde').addEventListener('click', () => {
        const rift = engine.outbreakRifts[Math.floor(Math.random() * engine.outbreakRifts.length)];
        if (rift) engine.spawnSandboxHorde(rift.x, rift.y);
    });

    const speedBtns = {
        pause: document.getElementById('btn-pause'),
        1: document.getElementById('btn-speed-1'),
        2: document.getElementById('btn-speed-2'),
        4: document.getElementById('btn-speed-4')
    };

    function updateSpeedUI() {
        Object.values(speedBtns).forEach(b => b.classList.remove('active'));
        if (uiState.paused) speedBtns.pause.classList.add('active');
        else speedBtns[uiState.speed].classList.add('active');
    }

    speedBtns.pause.addEventListener('click', () => { uiState.paused = !uiState.paused; updateSpeedUI(); });
    speedBtns[1].addEventListener('click', () => { uiState.paused = false; uiState.speed = 1; updateSpeedUI(); });
    speedBtns[2].addEventListener('click', () => { uiState.paused = false; uiState.speed = 2; updateSpeedUI(); });
    speedBtns[4].addEventListener('click', () => { uiState.paused = false; uiState.speed = 4; updateSpeedUI(); });

    document.getElementById('btn-mute').addEventListener('click', (e) => {
        const muted = audio.toggleMute();
        e.currentTarget.textContent = muted ? '🔇' : '🔊';
    });

    document.getElementById('btn-help').addEventListener('click', () => openModal('modal-help'));
    document.getElementById('btn-close-help').addEventListener('click', () => closeModal('modal-help'));
    document.getElementById('btn-help-ok').addEventListener('click', () => closeModal('modal-help'));

    document.getElementById('btn-open-maps').addEventListener('click', () => openModal('modal-maps'));
    document.getElementById('btn-close-maps').addEventListener('click', () => closeModal('modal-maps'));

    document.getElementById('btn-start-outbreak').addEventListener('click', () => {
        audio.init();
        uiState.paused = false;
        updateSpeedUI();
        setTool('select');
        engine.startOutbreak();
        syncPhaseButtons();
    });

    document.getElementById('btn-retry-plan').addEventListener('click', () => {
        engine.retryWithSavedPlan();
        setTool('select');
        syncPhaseButtons();
        showToast('Hazırlık aşamasına dönüldü — Planını düzenleyip tekrar dene!', 'info');
    });

    document.getElementById('btn-outcome-retry').addEventListener('click', () => {
        closeModal('modal-outcome');
        engine.retryWithSavedPlan();
        setTool('select');
        syncPhaseButtons();
    });

    document.getElementById('btn-outcome-newmap').addEventListener('click', () => {
        closeModal('modal-outcome');
        openModal('modal-maps');
    });

    document.getElementById('btn-outcome-next').addEventListener('click', () => {
        if (!uiState.pickedRelicId) return;
        roguelite.addRelic(uiState.pickedRelicId);
        roguelite.advanceStage(uiState.pendingBonusGold);
        renderRelicsStrip();
        closeModal('modal-outcome');
        engine.loadStage(uiState.currentMapData, null);
        setTool('select');
        syncPhaseButtons();
        showToast(`Aşama ${roguelite.stage} başladı! Zombiler artık çok daha hızlı mutasyon geçiriyor!`, 'success');
    });

    // Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        keysDown.add(e.code);

        if (uiState.editorMode) {
            if (e.code === 'Escape') setEditorMode(false);
            return;
        }

        if (e.code === 'Space') {
            e.preventDefault();
            if (engine.phase === 'outbreak') {
                uiState.paused = !uiState.paused;
                updateSpeedUI();
            }
        } else if (e.code === 'Enter') {
            if (uiState.tool === 'sanctuary' && uiState.sanctuaryDraft.length >= 3) {
                e.preventDefault();
                engine.placeSanctuaryPolygon(uiState.sanctuaryDraft);
                uiState.sanctuaryDraft = [];
            } else if (uiState.tool === 'wall' && uiState.wallChain.length > 0) {
                e.preventDefault();
                uiState.wallChain = [];
                uiState.wallDragStart = null;
            }
        } else if (e.code === 'Backspace') {
            if (uiState.tool === 'sanctuary' && uiState.sanctuaryDraft.length > 0) {
                e.preventDefault();
                uiState.sanctuaryDraft.pop();
            } else if (uiState.tool === 'wall' && uiState.wallChain.length > 0) {
                e.preventDefault();
                uiState.wallChain = [];
                uiState.wallDragStart = null;
            }
        } else if (e.code === 'Escape') {
            if (uiState.sanctuaryDraft.length > 0) {
                uiState.sanctuaryDraft = [];
            } else if (uiState.wallChain.length > 0) {
                uiState.wallChain = [];
                uiState.wallDragStart = null;
            } else {
                setTool('select');
            }
        } else if (e.code === 'KeyQ') setTool('sanctuary');
        else if (e.code === 'KeyE') setTool('wall');
        else if (e.code === 'KeyR') setTool('gate');
        else if (e.code === 'KeyG') setTool('mine');
        else if (e.code === 'KeyT') setTool('convoy');
        else if (e.code === 'Digit1') setTool('archer');
        else if (e.code === 'Digit2') setTool('fire_mage');
        else if (e.code === 'Digit3') setTool('frost_mage');
        else if (e.code === 'Digit4') setTool('knights');
        else if (e.code === 'Digit5') setTool('lightning');
        else if (e.code === 'Digit6') setTool('trebuchet');
        else if (e.code === 'KeyX') setTool('demolish');
        else if (e.code === 'KeyZ') setTool('spell_dragon');
        else if (e.code === 'KeyC') setTool('spell_frost');
        else if (e.code === 'KeyB') setTool('spell_holy');
        else if (e.code === 'KeyV') setTool('spell_meteor');
    });

    window.addEventListener('keyup', (e) => keysDown.delete(e.code));

    const overlayCanvas = document.getElementById('overlay-canvas');
    const viewport = document.getElementById('viewport');
    let isPanning = false;
    let panStartX = 0, panStartY = 0;
    let leftDownPos = null;
    let rightDownPos = null;
    let sanctuaryDown = null;
    let lastSanctuaryClick = { time: 0, sx: 0, sy: 0 };
    let wallDown = null;

    overlayCanvas.addEventListener('mousedown', (e) => {
        audio.init();
        const world = camera.screenToWorld(e.clientX, e.clientY);

        if (e.button === 1 || e.button === 2) {
            isPanning = true;
            panStartX = e.clientX;
            panStartY = e.clientY;
            if (e.button === 2) rightDownPos = { x: e.clientX, y: e.clientY };
            viewport.classList.add('cursor-grabbing');
            return;
        }

        if (e.button === 0) {
            // Editor Mode actions
            if (uiState.editorMode) {
                if (uiState.tool === 'ed_rift') engine.editorToggleRift(world.x, world.y);
                else if (uiState.tool === 'ed_building') {
                    const role = document.getElementById('ed-building-role').value;
                    engine.editorAddBuilding(world.x, world.y, role);
                } else if (uiState.tool === 'ed_bridge') {
                    uiState.wallDragStart = { x: world.x, y: world.y };
                } else if (uiState.tool === 'ed_water') engine.editorAddWater(world.x, world.y);
                else if (uiState.tool === 'ed_erase') engine.editorEraseAt(world.x, world.y);
                return;
            }

            if (uiState.tool === 'select') {
                leftDownPos = { x: e.clientX, y: e.clientY, world };

                // Check Convoy selection / rally
                const clickedConvoy = engine.findConvoyNear(world.x, world.y, 22);
                if (clickedConvoy) {
                    hideUpgradePopover();
                    uiState.selectedSquadId = null;
                    uiState.selectedConvoyId = clickedConvoy.id;
                    showToast('Tahliye Konvoyu seçildi — Sivilleri toplaması için bir mahalleye tıkla!', 'info');
                    return;
                }
                if (uiState.selectedConvoyId) {
                    engine.rallyConvoy(uiState.selectedConvoyId, world.x, world.y);
                    uiState.selectedConvoyId = null;
                    return;
                }

                // Check Knight Squad selection / rally
                const clickedSq = engine.findKnightSquadNear(world.x, world.y, 24);
                if (clickedSq) {
                    hideUpgradePopover();
                    uiState.selectedSquadId = clickedSq.id;
                    showToast('Şövalye Mangası seçildi — Gitmelerini istediğin sokağa tıkla.', 'info');
                    return;
                }
                if (uiState.selectedSquadId) {
                    engine.rallyNearestKnightSquad(uiState.selectedSquadId, world.x, world.y);
                    uiState.selectedSquadId = null;
                    return;
                }

                isPanning = true;
                panStartX = e.clientX;
                panStartY = e.clientY;
                viewport.classList.add('cursor-grabbing');
            } else if (uiState.tool === 'wall') {
                const snap = engine.findSnapWallEndpoint(world.x, world.y, 14);
                wallDown = { sx: e.clientX, sy: e.clientY, wx: snap.x, wy: snap.y, dragged: false };
                if (uiState.wallChain.length === 0) {
                    uiState.wallDragStart = { x: snap.x, y: snap.y };
                }
            } else if (uiState.tool === 'sanctuary') {
                const pts = uiState.sanctuaryDraft;
                if (pts.length >= 3 && Math.hypot(world.x - pts[0][0], world.y - pts[0][1]) <= 18) {
                    engine.placeSanctuaryPolygon(pts);
                    uiState.sanctuaryDraft = [];
                    sanctuaryDown = null;
                    return;
                }
                sanctuaryDown = { sx: e.clientX, sy: e.clientY, wx: world.x, wy: world.y, isFreehand: false };
            } else if (uiState.tool === 'gate') {
                engine.placeGate(world.x, world.y, 0);
            } else if (uiState.tool === 'mine') {
                engine.placeMine(world.x, world.y);
            } else if (uiState.tool === 'convoy') {
                engine.placeConvoy(world.x, world.y);
            } else if (GARRISON_SPECS[uiState.tool]) {
                if (engine.placeGarrison(world.x, world.y, uiState.tool)) {
                    updateHoverTooltip(e.clientX, e.clientY, uiState.hoveredBuilding);
                }
            } else if (uiState.tool === 'knights') {
                engine.placeKnightSquad(world.x, world.y);
            } else if (uiState.tool === 'demolish') {
                if (engine.demolishAt(world.x, world.y)) {
                    updateHoverTooltip(e.clientX, e.clientY, uiState.hoveredBuilding);
                }
            } else if (uiState.tool.startsWith('spell_')) {
                const key = uiState.tool.replace('spell_', '');
                if (engine.castSpell(key, world.x, world.y)) {
                    setTool('select');
                }
            }
        }
    });

    window.addEventListener('mousemove', (e) => {
        uiState.mouseScreen.x = e.clientX;
        uiState.mouseScreen.y = e.clientY;

        if (isPanning) {
            const dx = e.clientX - panStartX;
            const dy = e.clientY - panStartY;
            if (Math.hypot(dx, dy) > 3) hideUpgradePopover();
            camera.targetX -= dx / camera.zoom;
            camera.targetY -= dy / camera.zoom;
            panStartX = e.clientX;
            panStartY = e.clientY;
            return;
        }

        if (e.target === overlayCanvas) {
            const world = camera.screenToWorld(e.clientX, e.clientY);
            uiState.mouseWorld = world;
            uiState.hoveredBuilding = navGrid.findBuildingAt(world.x, world.y);
            updateHoverTooltip(e.clientX, e.clientY, uiState.hoveredBuilding);

            if (sanctuaryDown && uiState.tool === 'sanctuary') {
                if (!sanctuaryDown.isFreehand && Math.hypot(e.clientX - sanctuaryDown.sx, e.clientY - sanctuaryDown.sy) > 10) {
                    sanctuaryDown.isFreehand = true;
                    uiState.sanctuaryDraft = [[sanctuaryDown.wx, sanctuaryDown.wy], [world.x, world.y]];
                } else if (sanctuaryDown.isFreehand) {
                    const last = uiState.sanctuaryDraft[uiState.sanctuaryDraft.length - 1];
                    if (!last || Math.hypot(world.x - last[0], world.y - last[1]) >= 12) {
                        uiState.sanctuaryDraft.push([world.x, world.y]);
                    }
                }
            }

            if (wallDown && uiState.tool === 'wall') {
                if (Math.hypot(e.clientX - wallDown.sx, e.clientY - wallDown.sy) > 10) {
                    wallDown.dragged = true;
                }
            }
        } else {
            uiState.hoveredBuilding = null;
            document.getElementById('hover-tooltip').classList.add('hidden');
        }
    });

    window.addEventListener('mouseup', (e) => {
        if (isPanning) {
            isPanning = false;
            viewport.classList.remove('cursor-grabbing');
            if (e.button === 0 && leftDownPos && uiState.tool === 'select' && !uiState.editorMode) {
                const moved = Math.hypot(e.clientX - leftDownPos.x, e.clientY - leftDownPos.y);
                if (moved < 6) {
                    const b = navGrid.findBuildingAt(leftDownPos.world.x, leftDownPos.world.y);
                    if (b && b.garrison) showUpgradePopover(b);
                    else hideUpgradePopover();
                }
            }
            if (e.button === 2 && rightDownPos && !uiState.editorMode) {
                const moved = Math.hypot(e.clientX - rightDownPos.x, e.clientY - rightDownPos.y);
                if (moved < 6) {
                    if (uiState.tool === 'sanctuary' && uiState.sanctuaryDraft.length > 0) {
                        uiState.sanctuaryDraft.pop();
                    } else if (uiState.tool === 'wall' && uiState.wallChain.length > 0) {
                        uiState.wallChain = [];
                        uiState.wallDragStart = null;
                    } else if (uiState.tool !== 'select') {
                        setTool('select');
                    }
                }
            }
            leftDownPos = null;
            rightDownPos = null;
        }

        if (e.button === 0 && sanctuaryDown && uiState.tool === 'sanctuary') {
            if (sanctuaryDown.isFreehand) {
                const simplified = simplifyPolygon(uiState.sanctuaryDraft, 6);
                engine.placeSanctuaryPolygon(simplified);
                uiState.sanctuaryDraft = [];
            } else {
                const now = performance.now();
                const isDbl = (now - lastSanctuaryClick.time) < 320 &&
                    Math.hypot(e.clientX - lastSanctuaryClick.sx, e.clientY - lastSanctuaryClick.sy) < 12;
                if (isDbl && uiState.sanctuaryDraft.length >= 3) {
                    engine.placeSanctuaryPolygon(uiState.sanctuaryDraft);
                    uiState.sanctuaryDraft = [];
                    lastSanctuaryClick = { time: 0, sx: 0, sy: 0 };
                } else {
                    uiState.sanctuaryDraft.push([sanctuaryDown.wx, sanctuaryDown.wy]);
                    lastSanctuaryClick = { time: now, sx: e.clientX, sy: e.clientY };
                }
            }
            sanctuaryDown = null;
        }

        if (e.button === 0 && wallDown && uiState.tool === 'wall') {
            const end = camera.screenToWorld(e.clientX, e.clientY);
            const snapEnd = engine.findSnapWallEndpoint(end.x, end.y, 14);
            if (wallDown.dragged && uiState.wallChain.length === 0) {
                engine.placeWall(wallDown.wx, wallDown.wy, snapEnd.x, snapEnd.y);
                uiState.wallDragStart = null;
                uiState.wallChain = [];
            } else {
                if (uiState.wallChain.length === 0) {
                    uiState.wallChain = [[wallDown.wx, wallDown.wy]];
                    uiState.wallDragStart = null;
                } else {
                    const prev = uiState.wallChain[uiState.wallChain.length - 1];
                    if (Math.hypot(snapEnd.x - prev[0], snapEnd.y - prev[1]) >= 12) {
                        if (engine.placeWall(prev[0], prev[1], snapEnd.x, snapEnd.y)) {
                            const first = uiState.wallChain[0];
                            if (uiState.wallChain.length >= 2 && Math.hypot(snapEnd.x - first[0], snapEnd.y - first[1]) <= 14) {
                                uiState.wallChain = [];
                            } else {
                                uiState.wallChain.push([snapEnd.x, snapEnd.y]);
                            }
                        }
                    } else {
                        uiState.wallChain = [];
                    }
                }
            }
            wallDown = null;
        }

        if (e.button === 0 && uiState.editorMode && uiState.tool === 'ed_bridge' && uiState.wallDragStart) {
            const end = camera.screenToWorld(e.clientX, e.clientY);
            engine.editorAddBridge(uiState.wallDragStart.x, uiState.wallDragStart.y, end.x, end.y);
            uiState.wallDragStart = null;
        }
    });

    overlayCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

    overlayCanvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        hideUpgradePopover();
        const factor = e.deltaY < 0 ? 1.14 : 0.88;
        camera.zoomAt(e.clientX, e.clientY, factor);
    }, { passive: false });

    const miniCanvas = document.getElementById('minimap-canvas');
    let miniDragging = false;
    function panFromMini(e) {
        const rect = miniCanvas.getBoundingClientRect();
        const u = (e.clientX - rect.left) / rect.width;
        const v = (e.clientY - rect.top) / rect.height;
        camera.targetX = u * WORLD_W;
        camera.targetY = v * WORLD_H;
    }
    miniCanvas.addEventListener('mousedown', (e) => { miniDragging = true; panFromMini(e); });
    window.addEventListener('mousemove', (e) => { if (miniDragging) panFromMini(e); });
    window.addEventListener('mouseup', () => { miniDragging = false; });
}

function updateHoverTooltip(sx, sy, b) {
    const tt = document.getElementById('hover-tooltip');
    if (!b || uiState.selectedBuilding === b || uiState.editorMode) {
        tt.classList.add('hidden');
        return;
    }
    const role = BUILDING_ROLES[b.role] || BUILDING_ROLES.standard;
    document.getElementById('tt-title').textContent = b.name;
    document.getElementById('tt-role').textContent = role.label;
    document.getElementById('tt-bonus').textContent = role.bonusText;

    const garEl = document.getElementById('tt-garrison');
    if (b.garrison) {
        const spec = GARRISON_SPECS[b.garrison.type];
        const upHint = b.garrison.level < 3 ? ` • Tıkla & Yükselt (${engine.getUpgradeCost(b.garrison)}◆)` : ' • USTA';
        garEl.textContent = `Sv.${b.garrison.level} ${spec.glyph} ${spec.name} (${b.garrison.kills} öldürme)${upHint}`;
        garEl.classList.remove('hidden');
    } else {
        garEl.textContent = 'Boş bina — Kule/Garnizon yerleştirilebilir';
        garEl.classList.remove('hidden');
    }

    tt.style.left = `${Math.min(window.innerWidth - 250, sx)}px`;
    tt.style.top = `${Math.min(window.innerHeight - 140, sy)}px`;
    tt.classList.remove('hidden');
}

// ============================================================================
// HUD Sync & Main 60 FPS Loop
// ============================================================================
let lastTime = performance.now();
let fpsAcc = 0, fpsFrames = 0, uiSyncTimer = 0;

function syncHud() {
    const st = engine.stats;
    const isSandbox = roguelite.getDifficulty().sandbox;
    document.getElementById('stat-saved').textContent = st.saved.toLocaleString('tr-TR');
    document.getElementById('stat-civs').textContent = st.civs.toLocaleString('tr-TR');
    document.getElementById('stat-zombies').textContent = st.zombies.toLocaleString('tr-TR');
    document.getElementById('stat-kills').textContent = st.kills.toLocaleString('tr-TR');
    document.getElementById('stat-gold').textContent = isSandbox ? '∞' : Math.floor(engine.gold);
    document.getElementById('stat-mana').textContent = isSandbox ? '∞' : Math.floor(engine.mana);

    const total = Math.max(1, st.saved + st.civs + st.zombies);
    document.getElementById('bar-saved').style.width = `${(st.saved / total) * 100}%`;
    document.getElementById('bar-civs').style.width = `${(st.civs / total) * 100}%`;
    document.getElementById('bar-zombies').style.width = `${(st.zombies / total) * 100}%`;

    document.getElementById('agent-counter').textContent = `${st.saved + st.civs + st.zombies + st.knights} nokta`;

    const mods = roguelite.mods;
    for (const key of ['dragon', 'frost', 'holy', 'meteor']) {
        const spec = SPELL_SPECS[key];
        const maxCd = isSandbox ? 1.5 : spec.cooldown * mods.spellCdMult;
        const pct = maxCd > 0 ? Math.min(100, (engine.spellCds[key] / maxCd) * 100) : 0;
        const mask = document.getElementById(`cd-${key}`);
        if (mask) mask.style.height = `${pct}%`;

        const btn = document.getElementById(`btn-spell-${key}`);
        if (btn) {
            const cost = engine.getSpellManaCost(key);
            btn.disabled = engine.phase !== 'outbreak' || (!isSandbox && engine.mana < cost) || engine.spellCds[key] > 0;
        }
    }
}

function frame(now) {
    const rawDt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    fpsAcc += rawDt;
    fpsFrames++;
    if (fpsAcc >= 0.5) {
        document.getElementById('fps-counter').textContent = `${Math.round(fpsFrames / fpsAcc)} FPS`;
        fpsAcc = 0;
        fpsFrames = 0;
    }

    camera.update(rawDt, keysDown);

    if (!uiState.paused && !uiState.editorMode) {
        const subSteps = engine.phase === 'outbreak' ? uiState.speed : 1;
        const stepDt = Math.min(0.025, rawDt);
        for (let s = 0; s < subSteps; s++) {
            engine.step(stepDt);
        }
    }

    const shakeX = engine.cameraShake > 0 ? (Math.random() - 0.5) * engine.cameraShake * 2 : 0;
    const shakeY = engine.cameraShake > 0 ? (Math.random() - 0.5) * engine.cameraShake * 2 : 0;

    mapRenderer.render(camera, shakeX, shakeY);
    dotsRenderer.render(engine, camera, shakeX, shakeY);
    overlayRenderer.render(rawDt, engine, camera, uiState, shakeX, shakeY);

    uiSyncTimer += rawDt;
    if (uiSyncTimer >= 0.1) {
        uiSyncTimer = 0;
        syncHud();
        overlayRenderer.renderMinimap(engine, camera, mapRenderer.offscreen);
    }

    requestAnimationFrame(frame);
}

// ============================================================================
// Boot!
// ============================================================================
initMapSelectorModal();
bindEvents();
loadMapAndStartStage(OFFLINE_PRESETS[0].build(), true);
requestAnimationFrame(frame);
