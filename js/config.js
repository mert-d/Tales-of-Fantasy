// js/config.js — Core balance, commanders, difficulties, garrisons, convoys, mines, combos, meta-talents & relics

export const WORLD_W = 1600;
export const WORLD_H = 1200;
export const GRID_CELL = 8; // 8m per nav cell -> 200 x 150 grid (30,000 cells)
export const GRID_W = WORLD_W / GRID_CELL; // 200
export const GRID_H = WORLD_H / GRID_CELL; // 150

export const MAX_AGENTS = 12000;

// NavGrid cell types
export const CELL_OPEN     = 0;
export const CELL_BUILDING = 1;
export const CELL_WATER    = 2;
export const CELL_BRIDGE   = 3;
export const CELL_WALL     = 4;
export const CELL_GATE     = 5;
export const CELL_ROAD     = 6;

// Agent kinds
export const AGENT_CIVILIAN          = 0;
export const AGENT_SHAMBLER          = 1;
export const AGENT_RUNNER            = 2;
export const AGENT_BRUTE             = 3;
export const AGENT_NECROMANCER       = 4;
export const AGENT_KNIGHT            = 5;
export const AGENT_BLOATER           = 6;
export const AGENT_MUTANT_JUGGERNAUT = 7;
export const AGENT_MUTANT_STALKER    = 8;
export const AGENT_MUTANT_BROOD      = 9;

export const MUTANT_SPECS = {
    [AGENT_MUTANT_JUGGERNAUT]: {
        name: 'KAN AZMANI',
        desc: 'Duvar yıkan zırhlı mutasyon',
        hp: 780,
        speed: 27,
        radius: 7.8,
        auraColor: 'rgba(235, 58, 52, 0.7)',
        barColor: '#ef4444',
        textColor: '#ffc4c0',
        rewardGold: 110,
        rewardMana: 35
    },
    [AGENT_MUTANT_STALKER]: {
        name: 'GÖLGE AVCISI',
        desc: 'Sivil avlayarak hızlanan avcı mutasyon',
        hp: 420,
        speed: 68,
        radius: 5.8,
        auraColor: 'rgba(255, 148, 46, 0.75)',
        barColor: '#fb923c',
        textColor: '#ffe0b8',
        rewardGold: 100,
        rewardMana: 35
    },
    [AGENT_MUTANT_BROOD]: {
        name: 'VEBA ANASI',
        desc: 'Büyü emip yeni zombiler doğuran kuluçka mutasyon',
        hp: 640,
        speed: 29,
        radius: 7.2,
        auraColor: 'rgba(182, 245, 76, 0.72)',
        barColor: '#a3e635',
        textColor: '#e4ffad',
        rewardGold: 120,
        rewardMana: 40
    }
};

// Civilian sub-states
export const CIV_CALM      = 0;
export const CIV_PANIC     = 1;
export const CIV_SHELTERED = 2;

// Playable Fantasy Commanders
export const COMMANDERS = [
    {
        id: 'architect',
        name: 'Kraliyet Mimarı',
        icon: '🏰',
        tag: 'SAVUNMA & DUVAR',
        desc: 'Duvar ve Kapılar +%30 can, -%20 maliyet kazanır. Her aşamaya +100 ekstra Altın ile başlarsın.',
        apply: (m) => { m.wallHpMult *= 1.30; m.wallCostMult *= 0.80; m.bonusStartGold += 100; }
    },
    {
        id: 'archmage',
        name: 'Yüce Başbüyücü',
        icon: '🔮',
        tag: 'BÜYÜ & MANA',
        desc: 'Ateş, Buz ve Yıldırım kuleleri +%25 hasar verir. +45 başlangıç Manası ve büyü bekleme süreleri -%18 azalır.',
        apply: (m) => { m.fireDamageMult *= 1.25; m.lightningDamageMult *= 1.25; m.bonusStartMana += 45; m.spellCdMult *= 0.82; m.manaGainMult *= 1.25; }
    },
    {
        id: 'dragonlord',
        name: 'Ejderha Süvarisi',
        icon: '🐉',
        tag: 'HÜCUM & EJDERHA',
        desc: 'Ejderha Saldırısı yarı Mana harcar ve +%35 hasar verir. Şövalye mangaları +2 ekstra askerle başlar.',
        apply: (m) => { m.dragonManaMult *= 0.55; m.dragonDamageMult *= 1.35; m.knightCountBonus += 2; m.knightDamageMult *= 1.20; }
    }
];

// Difficulty / Game Modes
export const DIFFICULTIES = {
    normal: {
        id: 'normal',
        name: 'Normal',
        desc: 'Dengeli roguelite kampanya',
        zombieCountMult: 1.0,
        zombieHpMult: 1.0,
        zombieSpeedMult: 1.0,
        goldMult: 1.0,
        shardMult: 1.0,
        friendlyFire: false,
        sandbox: false
    },
    hardcore: {
        id: 'hardcore',
        name: 'Hardcore',
        desc: '+%40 zombi, dost ateşi açık, +50% Ruh Kristali',
        zombieCountMult: 1.4,
        zombieHpMult: 1.22,
        zombieSpeedMult: 1.12,
        goldMult: 0.9,
        shardMult: 1.5,
        friendlyFire: true,
        sandbox: false
    },
    sandbox: {
        id: 'sandbox',
        name: 'Sandbox',
        desc: 'Sınırsız altın & mana — serbest deney modu',
        zombieCountMult: 1.2,
        zombieHpMult: 1.0,
        zombieSpeedMult: 1.0,
        goldMult: 1.0,
        shardMult: 0.25,
        friendlyFire: false,
        sandbox: true
    }
};

// Permanent Meta-Progression Talents (Purchased with Soul Shards ✧)
export const META_TALENTS = [
    {
        id: 'royal_treasury',
        name: 'Kraliyet Kasası',
        icon: '◆',
        maxRank: 3,
        baseCost: 25,
        desc: 'Her aşamaya seviye başına +75 ekstra başlangıç Altını ile başla.',
        apply: (m, r) => { m.bonusStartGold += r * 75; }
    },
    {
        id: 'ancient_runestone',
        name: 'Kadim Rün Taşı',
        icon: '🛡',
        maxRank: 3,
        baseCost: 25,
        desc: 'Tüm Rünik Duvar ve Kutsal Kapıların canı seviye başına +%18 artar.',
        apply: (m, r) => { m.wallHpMult *= (1 + r * 0.18); }
    },
    {
        id: 'arcane_guild',
        name: 'Büyücü & Okçu Loncası',
        icon: '➶',
        maxRank: 3,
        baseCost: 30,
        desc: 'Tüm bina garnizonlarının hasarı seviye başına +%12 artar.',
        apply: (m, r) => { m.globalDamageMult *= (1 + r * 0.12); }
    },
    {
        id: 'armored_convoy',
        name: 'Zırhlı Tahliye Konvoyu',
        icon: '🚐',
        maxRank: 3,
        baseCost: 25,
        desc: 'Tahliye Konvoyları seviye başına +10 sivil kapasitesi ve +%18 hız kazanır.',
        apply: (m, r) => { m.convoyCapBonus += r * 10; m.convoySpeedMult *= (1 + r * 0.18); }
    },
    {
        id: 'storm_catalyst',
        name: 'Elemental Katalizör',
        icon: '⚡',
        maxRank: 3,
        baseCost: 30,
        desc: 'Buz+Ateş ve Buz+Yıldırım kombo hasarı seviye başına +%30 artar, +20 başlangıç Manası.',
        apply: (m, r) => { m.comboDamageMult *= (1 + r * 0.30); m.bonusStartMana += r * 20; }
    },
    {
        id: 'mutant_slayer',
        name: 'Mutasyon Avcısı',
        icon: '🧬',
        maxRank: 3,
        baseCost: 35,
        desc: 'Mutasyon geçiren Apex zombilere seviye başına +%20 ekstra hasar.',
        apply: (m, r) => { m.mutantDamageMult *= (1 + r * 0.20); }
    },
    {
        id: 'mine_sapper',
        name: 'Rünik Mayın Ustası',
        icon: '💣',
        maxRank: 3,
        baseCost: 25,
        desc: 'Rünik Mayın maliyeti seviye başına %18 düşer ve patlama çapı +%15 büyür.',
        apply: (m, r) => { m.mineCostMult *= Math.pow(0.82, r); m.mineRadiusMult *= (1 + r * 0.15); }
    },
    {
        id: 'beacon_light',
        name: 'Sığınak Işığı',
        icon: '◎',
        maxRank: 3,
        baseCost: 25,
        desc: 'Siviller seviye başına %12 daha hızlı kaçar, Sığınak çizim maliyeti %12 düşer ve başlangıç alanı büyür.',
        apply: (m, r) => { m.civSpeedMult *= (1 + r * 0.12); m.sanctuaryRadiusBonus += r * 10; m.sanctuaryCostMult *= Math.pow(0.88, r); }
    }
];

// Real-world OSM building -> Fantasy role mapping
export const BUILDING_ROLES = {
    standard: {
        id: 'standard',
        label: 'Şehir Binası',
        color: '#2d323b',
        stroke: '#404754',
        bonusText: 'Standart garnizon noktası',
        rangeMult: 1.0,
        damageMult: 1.0,
        fireRateMult: 1.0,
        healAura: 0
    },
    academy: {
        id: 'academy',
        label: 'Büyü Akademisi (Okul / Kütüphane)',
        color: '#283549',
        stroke: '#4d73a8',
        bonusText: 'Büyü ve Yıldırım kulelerine +%30 Menzil & +%25 Hasar',
        rangeMult: 1.30,
        damageMult: 1.25,
        fireRateMult: 1.0,
        healAura: 0,
        preferred: ['fire_mage', 'frost_mage', 'lightning']
    },
    temple: {
        id: 'temple',
        label: 'Şifa Tapınağı (Hastane / Klinik)',
        color: '#233d38',
        stroke: '#4ba38b',
        bonusText: 'Yakındaki duvar, konvoy ve şövalyeleri iyileştirir',
        rangeMult: 1.10,
        damageMult: 1.0,
        fireRateMult: 1.15,
        healAura: 18
    },
    shrine: {
        id: 'shrine',
        label: 'Kadim Sunak (Tarihi / İbadethane)',
        color: '#403523',
        stroke: '#c99c47',
        bonusText: 'Tüm birliklere +%25 Atış Hızı & +%20 Hasar',
        rangeMult: 1.15,
        damageMult: 1.20,
        fireRateMult: 1.25,
        healAura: 8
    },
    market: {
        id: 'market',
        label: 'Hazine & Pazar (Ticaret)',
        color: '#3c2e28',
        stroke: '#b57b52',
        bonusText: 'Garnizon kurulduğunda öldürme başına +2 Altın',
        rangeMult: 1.05,
        damageMult: 1.05,
        fireRateMult: 1.0,
        goldOnKill: 2,
        healAura: 0
    }
};

// Costs & tactical structures
export const COSTS = {
    sanctuary: 120,
    sanctuaryMin: 45,
    sanctuaryPer100m2: 0.85,
    wallPerMeter: 0.75,
    wallMin: 12,
    gate: 45,
    mine: 35,
    convoy: 115,
    archer: 70,
    fire_mage: 110,
    frost_mage: 90,
    lightning: 130,
    trebuchet: 145,
    knights: 100
};

export const GARRISON_UPGRADES = {
    2: { cost: 85,  dmgMult: 1.40, rangeMult: 1.14, rateMult: 1.18, label: 'Sv.2 Kıdemli' },
    3: { cost: 145, dmgMult: 1.90, rangeMult: 1.28, rateMult: 1.32, label: 'Sv.3 Usta' }
};

export const GARRISON_SPECS = {
    archer: {
        id: 'archer',
        name: 'Elf Okçuları',
        lv3Name: 'Kraliyet Nişancıları (Çift Ok)',
        cost: COSTS.archer,
        range: 175,
        damage: 25,
        fireRate: 2.35,
        splash: 0,
        slow: 0,
        projSpeed: 580,
        projColor: '#7ee6a3',
        color: '#52c48a',
        glyph: '➶'
    },
    fire_mage: {
        id: 'fire_mage',
        name: 'Ateş Büyücüleri',
        lv3Name: 'Cehennem Kulesi (Yanan Zemin)',
        cost: COSTS.fire_mage,
        range: 155,
        damage: 35,
        fireRate: 0.98,
        splash: 42,
        slow: 0,
        projSpeed: 320,
        projColor: '#ff8a3d',
        color: '#e87e38',
        glyph: '✹'
    },
    frost_mage: {
        id: 'frost_mage',
        name: 'Buz Büyücüleri',
        lv3Name: 'Buzul Kalesi (Dondurucu Şok)',
        cost: COSTS.frost_mage,
        range: 162,
        damage: 16,
        fireRate: 1.38,
        splash: 48,
        slow: 0.54,
        slowDuration: 3.4,
        projSpeed: 370,
        projColor: '#7ad1ff',
        color: '#6cb8f0',
        glyph: '❄'
    },
    lightning: {
        id: 'lightning',
        name: 'Yıldırım Kulesi',
        lv3Name: 'Fırtına Zirvesi (6 Zincir + Şok)',
        cost: COSTS.lightning,
        range: 170,
        damage: 38,
        fireRate: 1.15,
        chains: 3,
        splash: 0,
        slow: 0,
        projSpeed: 0, // Instant hitscan chain bolt!
        projColor: '#b7ecff',
        color: '#73d0ff',
        glyph: '⚡'
    },
    trebuchet: {
        id: 'trebuchet',
        name: 'Kutsal Mancınık',
        lv3Name: 'Güneş Kuşatması (3 Parçalı Kaya)',
        cost: COSTS.trebuchet,
        range: 275,
        damage: 85,
        fireRate: 0.45,
        splash: 56,
        slow: 0,
        projSpeed: 245,
        projColor: '#f5d27a',
        color: '#d4a64a',
        glyph: '🪨'
    }
};

export const SPELL_SPECS = {
    dragon: {
        id: 'dragon',
        name: 'Ejderha Saldırısı',
        manaCost: 45,
        cooldown: 22,
        radius: 108,
        duration: 11,
        damage: 78,
        breathSplash: 44
    },
    frost: {
        id: 'frost',
        name: 'Buz Fırtınası',
        manaCost: 30,
        cooldown: 16,
        radius: 140,
        freezeDuration: 5.0,
        damage: 30
    },
    meteor: {
        id: 'meteor',
        name: 'Güneş Meteoru',
        manaCost: 70,
        cooldown: 28,
        radius: 118,
        delay: 1.15,
        damage: 350,
        hurtsCivilians: true,
        collapsesBridges: true
    },
    holy: {
        id: 'holy',
        name: 'Kutsal Kalkan',
        manaCost: 35,
        cooldown: 18,
        radius: 130,
        healPct: 0.65,
        knockback: 68
    }
};

export const TOOL_HINTS = {
    select: 'Haritayı sürükle, garnizonlu binaya tıkla (Yükselt!), Şövalye veya Konvoy seçip yönlendir.',
    sanctuary: 'GÜVENLİ BÖLGE ÇİZ: Köşe köşe tıkla (ilk noktaya tıkla / çift tık / Enter kapatır) VEYA basılı tutup serbest çiz! Sağ tık geri alır.',
    wall: 'ZİNCİRLİ DUVAR: Tıkla-tıkla devamlı duvar çek (köşelere mıknatıslanır, Sağ tık / Enter bitirir) VEYA sürükleyip tek duvar çiz.',
    gate: 'Yola veya duvar hattına tıkla: Siviller/Konvoylar geçer, Zombiler takılır (45◆).',
    mine: 'Sokak veya köprüye tıkla: 3+ zombi veya Mutant basınca patlayan Rünik Mayın (35◆, dost ateşi yok).',
    convoy: 'Yola tıkla: Sıkışan sivilleri toplayıp Sığınağa taşıyan Zırhlı Tahliye Konvoyu (+3◆/sivil, 115◆).',
    archer: 'Gerçek bir BİNANIN üstüne tıkla: Uzun menzilli Elf Okçuları (70◆).',
    fire_mage: 'Gerçek bir BİNANIN üstüne tıkla: Alan hasarlı Ateş Büyücüleri — Buzla KOMBO yapar! (110◆).',
    frost_mage: 'Gerçek bir BİNANIN üstüne tıkla: Sürüyü yavaşlatan Buz Büyücüleri — Ateş/Yıldırım ile KOMBO! (90◆).',
    lightning: 'Gerçek bir BİNANIN üstüne tıkla: 3 zombiye seken Yıldırım Kulesi — Buzla KOMBO yapar! (130◆).',
    trebuchet: 'Gerçek bir BİNANIN üstüne tıkla: Devasa menzilli Kutsal Mancınık — Mutantlara ekstra hasar! (145◆).',
    knights: 'Bir sokağa tıkla: 6 kişilik mobil Şövalye Mangası konuşlandır (100◆).',
    demolish: 'Kaldırmak istediğin Duvar, Kapı, Mayın, Sığınak, Garnizon, Konvoy veya Şövalyelere tıkla.',
    spell_dragon: 'CANLI BÜYÜ: Ejderha seçili dairede dönerek zombilere alev kusar ve yeri yakar (45✦).',
    spell_frost: 'CANLI BÜYÜ: Geniş alandaki zombileri 5sn dondurur — Ateş/Yıldırım kombosu için ideal! (30✦).',
    spell_meteor: 'CANLI BÜYÜ: Devasa Meteor! Köprüleri YIKABİLİR — DİKKAT: Sivillere de zarar verir (70✦).',
    spell_holy: 'CANLI BÜYÜ: Alandaki Duvarları/Şövalyeleri/Konvoyları iyileştirir ve zombileri geri savurur (35✦).',
    // Map Editor hints
    ed_rift: 'EDİTÖR: Tıkladığın yere yeni bir Salgın Başlangıç Noktası ekle (mevcuduna tıkla: kaldır).',
    ed_building: 'EDİTÖR: Tıkladığın yere yeni bir şehir binası yerleştir.',
    ed_bridge: 'EDİTÖR: Su üstünde basılı tutup sürükle: Yeni geçilebilir köprü oluştur.',
    ed_water: 'EDİTÖR: Tıkladığın alana su/göl engeli ekle.',
    ed_erase: 'EDİTÖR: Tıkladığın binayı, köprüyü, suyu veya salgın noktasını sil.'
};

// 16 Synergistic Roguelite Relics
export const RELIC_POOL = [
    {
        id: 'chain_lightning',
        name: 'Zincirleme Yıldırım',
        icon: '⚡',
        rarity: 'DESTANSI',
        desc: 'Okçu ve Büyücü isabetlerinin %34 şansla yakındaki 2 zombiye yıldırım sıçratmasını sağlar.',
        apply: (m) => { m.chainChance += 0.34; }
    },
    {
        id: 'silver_arrows',
        name: 'Gümüş Elf Okları',
        icon: '➶',
        rarity: 'NADİR',
        desc: 'Elf Okçuları +40m menzil, +%40 hasar ve +%20 atış hızı kazanır.',
        apply: (m) => { m.archerRange += 40; m.archerDamageMult *= 1.4; m.archerRateMult *= 1.2; }
    },
    {
        id: 'runic_bastion',
        name: 'Alevli Rünik Duvarlar',
        icon: '🛡',
        rarity: 'NADİR',
        desc: 'Tüm Rünik Duvar ve Kapıların canı +%65 artar; vuran zombiler her saniye yanar.',
        apply: (m) => { m.wallHpMult *= 1.65; m.wallThorns += 20; }
    },
    {
        id: 'shatter_ice',
        name: 'Buz Kırıcı Lanet',
        icon: '❄',
        rarity: 'DESTANSI',
        desc: 'Donmuş/yavaşlamış zombiler +%75 ekstra hasar alır ve Elemental Kombo gücü +%50 artar.',
        apply: (m) => { m.shatterBonus += 0.75; m.comboDamageMult *= 1.5; }
    },
    {
        id: 'dragon_pact',
        name: 'Ejderha Efendisi',
        icon: '🐉',
        rarity: 'EFSANEVİ',
        desc: 'Ejderha Saldırısı +5sn daha uzun kalır, alev hasarı +%45 artar ve bekleme süresi -%20 azalır.',
        apply: (m) => { m.dragonDurationBonus += 5; m.dragonDamageMult *= 1.45; m.spellCdMult *= 0.80; }
    },
    {
        id: 'evac_horn',
        name: 'Gümüş Tahliye Borusu',
        icon: '📯',
        rarity: 'YAYGIN',
        desc: 'Siviller %35 daha hızlı kaçar, Sığınak çizim maliyeti %30 düşer ve başlangıç alanı büyür.',
        apply: (m) => { m.civSpeedMult *= 1.35; m.sanctuaryRadiusBonus += 22; m.sanctuaryCostMult *= 0.70; }
    },
    {
        id: 'war_chest',
        name: 'Kraliyet Hazinesi',
        icon: '◆',
        rarity: 'YAYGIN',
        desc: 'Her yeni aşamaya +220 ekstra Altın ile başlarsın ve duvar maliyeti %25 düşer.',
        apply: (m) => { m.bonusStartGold += 220; m.wallCostMult *= 0.75; }
    },
    {
        id: 'hellfire_orbs',
        name: 'Kıyamet Küreleri',
        icon: '✹',
        rarity: 'NADİR',
        desc: 'Ateş Büyücüsü patlama alanı +%38 büyür, hasarı +%35 artar ve yerde ateş bırakır.',
        apply: (m) => { m.fireSplashMult *= 1.38; m.fireDamageMult *= 1.35; m.fireLeavesGround = true; }
    },
    {
        id: 'paladin_order',
        name: 'Ölümsüz Paladinler',
        icon: '⚔',
        rarity: 'NADİR',
        desc: 'Şövalye mangaları +3 ekstra şövalye, +%50 can ve güçlü can yenileme kazanır.',
        apply: (m) => { m.knightCountBonus += 3; m.knightHpMult *= 1.5; m.knightDamageMult *= 1.35; }
    },
    {
        id: 'mana_well',
        name: 'Ruh Pınarı',
        icon: '✦',
        rarity: 'YAYGIN',
        desc: 'Öldürülen zombilerden +%65 daha fazla Mana kazanılır ve aşamaya +40 Mana ile başlanır.',
        apply: (m) => { m.manaGainMult *= 1.65; m.bonusStartMana += 40; }
    },
    {
        id: 'holy_quarantine',
        name: 'Kutsal Karantina',
        icon: '✚',
        rarity: 'DESTANSI',
        desc: 'Siviller bulaşmaya karşı %45 direnç kazanır ve zombiler %12 yavaşlar.',
        apply: (m) => { m.infectionResist = Math.min(0.75, m.infectionResist + 0.45); m.zombieSpeedMult *= 0.88; }
    },
    {
        id: 'double_meteor',
        name: 'İkiz Göktaşı',
        icon: '☄',
        rarity: 'EFSANEVİ',
        desc: 'Güneş Meteoru arka arkaya 2 kez düşer, bekleme süresi %20 azalır ve sivillere %50 daha az zarar verir.',
        apply: (m) => { m.meteorCount += 1; m.spellCdMult *= 0.80; m.meteorSafeFactor *= 0.5; }
    },
    {
        id: 'frost_dominion',
        name: 'Kuzeyin Rüzgârı',
        icon: '🌬',
        rarity: 'NADİR',
        desc: 'Buz Büyücüleri ve Buz Fırtınası +35m alan ve +2sn daha uzun donma sağlar.',
        apply: (m) => { m.frostAreaBonus += 35; m.frostDurationBonus += 2.0; }
    },
    {
        id: 'bounty_hunter',
        name: 'Kelle Avcısı Fermanı',
        icon: '👑',
        rarity: 'YAYGIN',
        desc: 'Canlı savaşta öldürülen her 10 zombi için +18 Altın kazanarak anlık kule/duvar kur.',
        apply: (m) => { m.goldPer10Kills += 18; }
    },
    {
        id: 'master_builders',
        name: 'Lonca Ustaları',
        icon: '★',
        rarity: 'DESTANSI',
        desc: 'Tüm bina yükseltme maliyetleri %35 düşer ve tüm garnizonlar +%20 atış hızı kazanır.',
        apply: (m) => { m.upgradeCostMult *= 0.65; m.globalRateMult *= 1.20; }
    },
    {
        id: 'purifying_flame',
        name: 'Arındırıcı Alev',
        icon: '🧬',
        rarity: 'DESTANSI',
        desc: 'Mutasyon geçiren Apex zombilere +%55 ekstra hasar verir ve mutasyon hızını %40 yavaşlatır.',
        apply: (m) => { m.mutantDamageMult *= 1.55; m.mutationRateMult *= 0.60; }
    }
];

export function createBaseModifiers() {
    return {
        chainChance: 0,
        archerRange: 0,
        archerDamageMult: 1.0,
        archerRateMult: 1.0,
        globalRateMult: 1.0,
        globalDamageMult: 1.0,
        lightningDamageMult: 1.0,
        comboDamageMult: 1.0,
        wallHpMult: 1.0,
        wallThorns: 0,
        wallCostMult: 1.0,
        mineCostMult: 1.0,
        mineRadiusMult: 1.0,
        convoyCapBonus: 0,
        convoySpeedMult: 1.0,
        upgradeCostMult: 1.0,
        shatterBonus: 0,
        dragonDurationBonus: 0,
        dragonDamageMult: 1.0,
        dragonManaMult: 1.0,
        spellCdMult: 1.0,
        civSpeedMult: 1.0,
        sanctuaryRadiusBonus: 0,
        sanctuaryCostMult: 1.0,
        bonusStartGold: 0,
        bonusStartMana: 0,
        fireSplashMult: 1.0,
        fireDamageMult: 1.0,
        fireLeavesGround: false,
        knightCountBonus: 0,
        knightHpMult: 1.0,
        knightDamageMult: 1.0,
        manaGainMult: 1.0,
        infectionResist: 0,
        zombieSpeedMult: 1.0,
        meteorCount: 1,
        meteorSafeFactor: 1.0,
        frostAreaBonus: 0,
        frostDurationBonus: 0,
        holyBonusRadius: 0,
        holyDamage: 0,
        holyFullHeal: false,
        mutantDamageMult: 1.0,
        mutationRateMult: 1.0,
        goldPer10Kills: 5
    };
}
