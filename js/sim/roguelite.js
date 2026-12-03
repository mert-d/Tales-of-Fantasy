// js/sim/roguelite.js — Roguelite Run Progression, Persistent Soul Shard Talent Tree & High Scores

import { RELIC_POOL, COMMANDERS, DIFFICULTIES, META_TALENTS, createBaseModifiers } from '../config.js';

const STORAGE_KEY = 'tales_of_fantasy_records_v2';

export class RogueliteRun {
    constructor() {
        this.commanderId = 'architect';
        this.difficultyId = 'normal';
        this.records = this._loadRecords();
        this.reset();
    }

    _loadRecords() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                parsed.cities = parsed.cities || {};
                parsed.talents = parsed.talents || {};
                if (typeof parsed.soulShards !== 'number') parsed.soulShards = 40;
                return parsed;
            }
        } catch {
            // Ignore sandbox storage errors
        }
        // Start new players with 40 welcome Soul Shards so they can try the Talent Tree immediately!
        return { cities: {}, talents: {}, soulShards: 40, totalKills: 0, totalWins: 0 };
    }

    _saveRecords() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this.records));
        } catch {
            // Ignore storage errors
        }
    }

    getSoulShards() {
        return this.records.soulShards || 0;
    }

    getTalentRank(talentId) {
        return this.records.talents[talentId] || 0;
    }

    getTalentCost(talent) {
        const rank = this.getTalentRank(talent.id);
        return Math.round(talent.baseCost * (rank + 1));
    }

    buyTalent(talentId) {
        const talent = META_TALENTS.find(t => t.id === talentId);
        if (!talent) return { ok: false, reason: 'Yetenek bulunamadı.' };
        const rank = this.getTalentRank(talentId);
        if (rank >= talent.maxRank) return { ok: false, reason: 'Maksimum seviyede!' };
        const cost = this.getTalentCost(talent);
        if (this.getSoulShards() < cost) return { ok: false, reason: `Yeterli Ruh Kristali yok (${cost}✧ gerekli).` };

        this.records.soulShards -= cost;
        this.records.talents[talentId] = rank + 1;
        this._saveRecords();
        this.recomputeModifiers();
        return { ok: true, rank: rank + 1, cost };
    }

    awardRunShards(victory, savedRatio, kills) {
        const diff = this.getDifficulty();
        let raw = Math.floor(kills / 18) + (victory ? Math.round(savedRatio * 35) + this.stage * 10 : 6);
        const earned = Math.max(4, Math.round(raw * diff.shardMult));
        this.records.soulShards = (this.records.soulShards || 0) + earned;
        this.records.totalKills = (this.records.totalKills || 0) + kills;
        this._saveRecords();
        return earned;
    }

    recordVictory(cityId, savedRatio, rank, kills) {
        this.records.totalWins = (this.records.totalWins || 0) + 1;
        const pct = Math.round(savedRatio * 100);
        const prev = this.records.cities[cityId];
        if (!prev || pct > prev.bestPct) {
            this.records.cities[cityId] = { bestPct: pct, rank };
        }
        this._saveRecords();
    }

    getCityRecord(cityId) {
        return this.records.cities[cityId] || null;
    }

    setCommander(id) {
        if (COMMANDERS.some(c => c.id === id)) {
            this.commanderId = id;
            this.recomputeModifiers();
        }
    }

    setDifficulty(id) {
        if (DIFFICULTIES[id]) {
            this.difficultyId = id;
        }
    }

    getCommander() {
        return COMMANDERS.find(c => c.id === this.commanderId) || COMMANDERS[0];
    }

    getDifficulty() {
        return DIFFICULTIES[this.difficultyId] || DIFFICULTIES.normal;
    }

    reset() {
        this.stage = 1;
        this.relics = [];
        this.carryGold = 0;
        this.recomputeModifiers();
    }

    getStageConfig() {
        const s = this.stage;
        const diff = this.getDifficulty();
        const isSandbox = diff.sandbox;

        return {
            stage: s,
            civilianCount: Math.min(4500, 1050 + (s - 1) * 450),
            outbreakRifts: Math.min(4, 1 + Math.floor((s - 1) / 1)),
            initialZombiesPerRift: Math.round((28 + (s - 1) * 14) * diff.zombieCountMult),
            runnerRatio: Math.min(0.38, 0.09 + (s - 1) * 0.07),
            bloaterCount: s >= 2 ? Math.round((s - 1) * 3 * diff.zombieCountMult) : 0,
            bruteCount: s >= 2 ? Math.round((s - 1) * 4 * diff.zombieCountMult) : 0,
            necromancerCount: s >= 3 ? Math.round((s - 2) * 2 * diff.zombieCountMult) : 0,
            mutationRate: (0.85 + (s - 1) * 0.42) * (diff.id === 'hardcore' ? 1.35 : 1.0),
            maxMutants: Math.min(8, 2 + s),
            hasSurgeWave: s >= 2,
            startingGold: isSandbox
                ? 99999
                : Math.round((640 + (s - 1) * 140 + this.mods.bonusStartGold + this.carryGold) * diff.goldMult),
            startingMana: isSandbox ? 999 : 65 + this.mods.bonusStartMana,
            maxMana: isSandbox ? 999 : 170
        };
    }

    computeRank(savedRatio, victory) {
        if (!victory) return { rank: 'F', label: 'Şehir Düştü', bonusGold: 0 };
        if (savedRatio >= 0.85) return { rank: 'S', label: 'Efsanevi Kurtarış', bonusGold: 190 };
        if (savedRatio >= 0.65) return { rank: 'A', label: 'Üstün Savunma', bonusGold: 135 };
        if (savedRatio >= 0.40) return { rank: 'B', label: 'Zorlu Zafer', bonusGold: 90 };
        return { rank: 'C', label: 'Kıl Payı Hayatta Kalış', bonusGold: 55 };
    }

    rollDraftCards(count = 3) {
        const pool = [...RELIC_POOL];
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        return pool.slice(0, count);
    }

    addRelic(relicId) {
        const relic = RELIC_POOL.find(r => r.id === relicId);
        if (!relic) return null;
        this.relics.push(relic);
        this.recomputeModifiers();
        return relic;
    }

    recomputeModifiers() {
        this.mods = createBaseModifiers();
        // 1. Apply permanent Meta-Progression Talents
        for (const t of META_TALENTS) {
            const rank = this.getTalentRank(t.id);
            if (rank > 0) t.apply(this.mods, rank);
        }
        // 2. Apply selected Commander
        const cmd = this.getCommander();
        if (cmd) cmd.apply(this.mods);
        // 3. Apply Run Relics
        for (const r of this.relics) {
            r.apply(this.mods);
        }
    }

    advanceStage(bonusGold) {
        this.stage += 1;
        this.carryGold = bonusGold;
    }
}
