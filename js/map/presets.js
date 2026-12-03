// js/map/presets.js — 3 Hand-Crafted Realistic Offline City Maps (Istanbul, Venice, Manhattan)

import { WORLD_W, WORLD_H } from '../config.js';

// Seeded deterministic PRNG so every preset map is crisp and consistent
function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function makeBuilding(id, poly, role = 'standard', name = '') {
    let cx = 0, cy = 0, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of poly) {
        cx += x; cy += y;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
    }
    cx /= poly.length;
    cy /= poly.length;
    return {
        id,
        name: name || defaultNameForRole(role, id),
        role,
        poly,
        cx, cy,
        minX, minY, maxX, maxY,
        radius: Math.hypot(maxX - minX, maxY - minY) * 0.5,
        garrison: null
    };
}

function defaultNameForRole(role, id) {
    switch (role) {
        case 'academy': return `Akademi #${id}`;
        case 'temple': return `Şifa Evi #${id}`;
        case 'shrine': return `Kadim Sunak #${id}`;
        case 'market': return `Pazar Hanı #${id}`;
        default: return `Bina #${id}`;
    }
}

function rectPoly(x, y, w, h, angle = 0) {
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const pts = [
        [-w * 0.5, -h * 0.5],
        [ w * 0.5, -h * 0.5],
        [ w * 0.5,  h * 0.5],
        [-w * 0.5,  h * 0.5]
    ];
    return pts.map(([px, py]) => [cx + px * c - py * s, cy + px * s + py * c]);
}

function lShapePoly(x, y, w, h, cutW, cutH) {
    return [
        [x, y],
        [x + w, y],
        [x + w, y + h - cutH],
        [x + w - cutW, y + h - cutH],
        [x + w - cutW, y + h],
        [x, y + h]
    ];
}

function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i][0], yi = poly[i][1];
        const xj = poly[j][0], yj = poly[j][1];
        if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi + 1e-9) + xi)) {
            inside = !inside;
        }
    }
    return inside;
}

function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function pointNearAnyPolyline(px, py, polylines, pad) {
    for (const line of polylines) {
        const pts = line.pts || line;
        const w = (line.width || 18) * 0.5 + pad;
        for (let i = 0; i < pts.length - 1; i++) {
            if (distToSegment(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) < w) {
                return true;
            }
        }
    }
    return false;
}

function polyHitsWaterOrPark(poly, waters, parks, pad = 6) {
    for (const [x, y] of poly) {
        if (x < 24 || x > WORLD_W - 24 || y < 24 || y > WORLD_H - 24) return true;
        for (const w of waters) {
            if (pointInPoly(x, y, w)) return true;
        }
        for (const p of parks) {
            if (pointInPoly(x, y, p)) return true;
        }
    }
    // Check centroid too
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
    const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    for (const w of waters) if (pointInPoly(cx, cy, w)) return true;
    for (const p of parks) if (pointInPoly(cx, cy, p)) return true;
    return false;
}

// ============================================================================
// PRESET 1: İSTANBUL — Haliç & Tarihi Yarımada
// ============================================================================
function buildIstanbulPreset() {
    const rng = mulberry32(1453);
    const waters = [
        // Haliç (Golden Horn) sweeping across upper-north/east
        [
            [0, 180], [260, 215], [520, 260], [780, 285], [1040, 250],
            [1280, 195], [1500, 130], [1600, 110],
            [1600, 280], [1420, 315], [1160, 385], [860, 425],
            [560, 400], [290, 355], [0, 315]
        ]
    ];

    const parks = [
        // Gülhane / Sultanahmet green plaza
        [[1120, 690], [1340, 670], [1375, 835], [1145, 860]],
        // Karaköy waterfront park
        [[700, 50], [920, 40], [940, 145], [710, 165]]
    ];

    const bridges = [
        // Unkapanı Köprüsü
        { pts: [[490, 225], [465, 425]], width: 26, name: 'Unkapanı Köprüsü' },
        // Galata Köprüsü
        { pts: [[1075, 220], [1110, 415]], width: 30, name: 'Galata Köprüsü' }
    ];

    const roads = [
        // North shore (Beyoğlu / Karaköy)
        { pts: [[40, 110], [490, 155], [1075, 165], [1560, 75]], width: 24 },
        { pts: [[240, 20], [270, 190]], width: 16 },
        { pts: [[490, 20], [490, 235]], width: 22 },
        { pts: [[1075, 20], [1075, 230]], width: 24 },
        { pts: [[1340, 20], [1355, 165]], width: 18 },
        // South shore (Eminönü / Fatih / Divanyolu)
        { pts: [[40, 450], [465, 470], [820, 495], [1110, 455], [1560, 370]], width: 26 },
        { pts: [[40, 680], [430, 660], [780, 710], [1110, 665], [1560, 640]], width: 26 },
        { pts: [[40, 930], [470, 905], [850, 960], [1220, 930], [1560, 960]], width: 24 },
        { pts: [[40, 1110], [520, 1095], [1040, 1115], [1560, 1085]], width: 20 },
        // Cross streets (South)
        { pts: [[210, 380], [195, 700], [220, 1150]], width: 18 },
        { pts: [[465, 415], [440, 690], [475, 1160]], width: 24 },
        { pts: [[790, 445], [780, 710], [835, 1160]], width: 22 },
        { pts: [[1110, 410], [1110, 675], [1100, 1160]], width: 24 },
        { pts: [[1405, 345], [1425, 650], [1410, 1150]], width: 20 }
    ];

    const allAvoidLines = [...roads, ...bridges];
    const buildings = [];
    let bid = 1;

    // Iconic Landmarks first
    const landmarks = [
        { x: 1215, y: 540, w: 96, h: 72, role: 'shrine', name: 'Ayasofya Kadim Sunağı' },
        { x: 600, y: 560, w: 112, h: 76, role: 'market', name: 'Kapalıçarşı Hanı' },
        { x: 300, y: 760, w: 86, h: 62, role: 'academy', name: 'İstanbul Büyü Akademisi' },
        { x: 895, y: 780, w: 82, h: 58, role: 'temple', name: 'Çapa Şifa Tapınağı' },
        { x: 820, y: 55, w: 68, h: 52, role: 'shrine', name: 'Galata Kulesi Sunağı' },
        { x: 295, y: 52, w: 72, h: 48, role: 'temple', name: 'Beyoğlu Şifa Evi' }
    ];
    for (const lm of landmarks) {
        buildings.push(makeBuilding(bid++, rectPoly(lm.x, lm.y, lm.w, lm.h), lm.role, lm.name));
    }

    // Populate urban blocks densely around roads
    for (let gy = 45; gy < WORLD_H - 50; gy += 48) {
        for (let gx = 48; gx < WORLD_W - 50; gx += 54) {
            const x = gx + (rng() - 0.5) * 14;
            const y = gy + (rng() - 0.5) * 14;
            const w = 26 + rng() * 26;
            const h = 22 + rng() * 24;
            const poly = rng() < 0.25 ? lShapePoly(x, y, w, h, w * 0.42, h * 0.42) : rectPoly(x, y, w, h, (rng() - 0.5) * 0.16);
            if (polyHitsWaterOrPark(poly, waters, parks)) continue;
            if (pointNearAnyPolyline(x + w * 0.5, y + h * 0.5, allAvoidLines, Math.max(w, h) * 0.5 + 3)) continue;
            // Overlap check with existing buildings
            let overlaps = false;
            const cx = x + w * 0.5, cy = y + h * 0.5, r = Math.hypot(w, h) * 0.5 + 4;
            for (const b of buildings) {
                if (Math.hypot(b.cx - cx, b.cy - cy) < b.radius + r * 0.85) { overlaps = true; break; }
            }
            if (overlaps) continue;
            const roll = rng();
            let role = 'standard';
            if (roll < 0.06) role = 'market';
            else if (roll < 0.10) role = 'academy';
            else if (roll < 0.13) role = 'temple';
            else if (roll < 0.16) role = 'shrine';
            buildings.push(makeBuilding(bid++, poly, role));
        }
    }

    return {
        id: 'istanbul',
        name: 'İstanbul — Haliç & Yarımada',
        tag: 'KÖPRÜ & DARBOĞAZ',
        desc: 'Haliç kıyısı, iki kritik köprü, Kapalıçarşı ve yoğun tarihi sokaklar. Köprüleri tut ya da yarımadayı karantinaya al.',
        waters,
        parks,
        roads,
        bridges,
        buildings,
        suggestedOutbreaks: [
            { x: 140, y: 120 },   // North-west Beyoğlu outbreak
            { x: 1470, y: 950 },  // South-east
            { x: 1450, y: 100 },  // North-east
            { x: 180, y: 1030 }   // South-west
        ],
        suggestedSanctuary: { x: 1185, y: 745 }
    };
}

// ============================================================================
// PRESET 2: VENEDİK — Büyük Kanal & Köprüler
// ============================================================================
function buildVenicePreset() {
    const rng = mulberry32(1600);
    const waters = [
        // Winding Grand Canal slicing vertically through center
        [
            [640, 0], [760, 0], [785, 220], [910, 420], [925, 640],
            [790, 840], [740, 1030], [770, 1200],
            [635, 1200], [605, 1020], [655, 810], [785, 625],
            [770, 440], [645, 240]
        ],
        // Side canal West
        [
            [0, 520], [680, 560], [680, 620], [0, 580]
        ],
        // Side canal East
        [
            [860, 490], [1600, 440], [1600, 505], [860, 555]
        ]
    ];

    const parks = [
        // Piazza San Marco (stone plaza / open sanctuary ideal spot)
        [[1120, 740], [1340, 740], [1340, 910], [1120, 910]]
    ];

    const bridges = [
        // 3 Grand Canal bridges + 2 side canal bridges
        { pts: [[615, 210], [815, 215]], width: 24, name: 'Scalzi Köprüsü' },
        { pts: [[735, 625], [955, 635]], width: 28, name: 'Rialto Köprüsü' },
        { pts: [[585, 985], [785, 990]], width: 24, name: 'Accademia Köprüsü' },
        { pts: [[310, 500], [310, 645]], width: 22, name: 'Batı Kanal Köprüsü' },
        { pts: [[1230, 430], [1230, 575]], width: 24, name: 'Doğu Kanal Köprüsü' }
    ];

    const roads = [
        { pts: [[60, 210], [645, 210]], width: 20 },
        { pts: [[785, 215], [1540, 220]], width: 20 },
        { pts: [[60, 385], [640, 390]], width: 18 },
        { pts: [[910, 340], [1540, 330]], width: 18 },
        { pts: [[60, 760], [640, 765]], width: 20 },
        { pts: [[870, 815], [1540, 815]], width: 22 },
        { pts: [[60, 985], [610, 985]], width: 20 },
        { pts: [[755, 990], [1540, 1005]], width: 20 },
        // Vertical alleys
        { pts: [[310, 60], [310, 520]], width: 20 },
        { pts: [[310, 620], [310, 1140]], width: 20 },
        { pts: [[1230, 60], [1230, 450]], width: 22 },
        { pts: [[1230, 550], [1230, 1140]], width: 22 },
        { pts: [[1440, 60], [1440, 440]], width: 16 },
        { pts: [[1440, 515], [1440, 1140]], width: 16 }
    ];

    const allAvoidLines = [...roads, ...bridges];
    const buildings = [];
    let bid = 1;

    const landmarks = [
        { x: 1365, y: 745, w: 85, h: 90, role: 'shrine', name: 'San Marco Bazilikası' },
        { x: 965, y: 580, w: 74, h: 56, role: 'market', name: 'Rialto Loncası' },
        { x: 430, y: 265, w: 78, h: 54, role: 'academy', name: 'Ca\' Foscari Akademisi' },
        { x: 990, y: 245, w: 76, h: 56, role: 'temple', name: 'Venedik Şifa Manastırı' },
        { x: 420, y: 825, w: 76, h: 56, role: 'shrine', name: 'Salute Sunağı' }
    ];
    for (const lm of landmarks) {
        buildings.push(makeBuilding(bid++, rectPoly(lm.x, lm.y, lm.w, lm.h), lm.role, lm.name));
    }

    for (let gy = 48; gy < WORLD_H - 48; gy += 46) {
        for (let gx = 48; gx < WORLD_W - 48; gx += 50) {
            const x = gx + (rng() - 0.5) * 10;
            const y = gy + (rng() - 0.5) * 10;
            const w = 24 + rng() * 24;
            const h = 22 + rng() * 22;
            const poly = rng() < 0.3 ? lShapePoly(x, y, w, h, w * 0.4, h * 0.4) : rectPoly(x, y, w, h);
            if (polyHitsWaterOrPark(poly, waters, parks)) continue;
            if (pointNearAnyPolyline(x + w * 0.5, y + h * 0.5, allAvoidLines, Math.max(w, h) * 0.5 + 3)) continue;
            let overlaps = false;
            const cx = x + w * 0.5, cy = y + h * 0.5, r = Math.hypot(w, h) * 0.5 + 3;
            for (const b of buildings) {
                if (Math.hypot(b.cx - cx, b.cy - cy) < b.radius + r * 0.85) { overlaps = true; break; }
            }
            if (overlaps) continue;
            const roll = rng();
            let role = 'standard';
            if (roll < 0.07) role = 'market';
            else if (roll < 0.11) role = 'academy';
            else if (roll < 0.14) role = 'temple';
            else if (roll < 0.17) role = 'shrine';
            buildings.push(makeBuilding(bid++, poly, role));
        }
    }

    return {
        id: 'venice',
        name: 'Venedik — Büyük Kanal',
        tag: 'ADALAR & 5 KÖPRÜ',
        desc: 'Kanallarla 4 adaya bölünmüş şehir! Zombiler sudan geçemez — 5 dar taş köprüyü duvar ve büyücülerle kilitle.',
        waters,
        parks,
        roads,
        bridges,
        buildings,
        suggestedOutbreaks: [
            { x: 180, y: 210 },   // North-west island
            { x: 180, y: 985 },   // South-west island
            { x: 1410, y: 215 },  // North-east island
            { x: 520, y: 760 }    // West central
        ],
        suggestedSanctuary: { x: 1225, y: 825 }
    };
}

// ============================================================================
// PRESET 3: MANHATTAN — Midtown Izgara & Park
// ============================================================================
function buildManhattanPreset() {
    const rng = mulberry32(1929);
    const waters = [
        // Hudson River along western edge
        [[0, 0], [135, 0], [115, 420], [145, 860], [120, 1200], [0, 1200]]
    ];

    const parks = [
        // Central Park southern corner
        [[460, 100], [920, 100], [920, 375], [460, 375]]
    ];

    const bridges = [
        { pts: [[85, 620], [195, 620]], width: 26, name: 'Hudson İskelesi' }
    ];

    const roads = [];
    // Wide Manhattan Avenues (vertical)
    const avenues = [220, 430, 680, 955, 1190, 1420];
    for (const ax of avenues) {
        if (ax === 680) {
            // Interrupted by Central Park
            roads.push({ pts: [[ax, 375], [ax, 1170]], width: 26 });
        } else {
            roads.push({ pts: [[ax, 30], [ax, 1170]], width: 26 });
        }
    }
    // Cross streets (horizontal)
    const streets = [80, 235, 405, 575, 745, 915, 1085];
    for (const sy of streets) {
        if (sy === 235) {
            roads.push({ pts: [[160, sy], [450, sy]], width: 20 });
            roads.push({ pts: [[930, sy], [1565, sy]], width: 20 });
        } else {
            roads.push({ pts: [[160, sy], [1565, sy]], width: 22 });
        }
    }

    const allAvoidLines = [...roads, ...bridges];
    const buildings = [];
    let bid = 1;

    // Crisp city-block towers inside each grid rectangle
    const xRanges = [[245, 405], [455, 655], [705, 930], [980, 1165], [1215, 1395], [1445, 1555]];
    const yRanges = [[102, 212], [258, 382], [428, 552], [598, 722], [768, 892], [938, 1062], [1108, 1168]];

    for (let yi = 0; yi < yRanges.length; yi++) {
        for (let xi = 0; xi < xRanges.length; xi++) {
            const [x0, x1] = xRanges[xi];
            const [y0, y1] = yRanges[yi];
            const bw = x1 - x0;
            const bh = y1 - y0;

            // Split each city block into 2-4 skyscrapers/buildings with narrow alleys
            const cols = bw > 170 ? 3 : 2;
            const rows = bh > 95 ? 2 : 1;
            const gap = 8;
            const cellW = (bw - gap * (cols - 1)) / cols;
            const cellH = (bh - gap * (rows - 1)) / rows;

            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const bx = x0 + c * (cellW + gap);
                    const by = y0 + r * (cellH + gap);
                    const poly = rectPoly(bx, by, cellW - 2, cellH - 2);
                    if (polyHitsWaterOrPark(poly, waters, parks)) continue;
                    if (pointNearAnyPolyline(bx + cellW * 0.5, by + cellH * 0.5, allAvoidLines, 6)) continue;

                    const roll = rng();
                    let role = 'standard';
                    let name = '';
                    if (xi === 2 && yi === 3 && r === 0 && c === 0) {
                        role = 'shrine'; name = 'Grand Central Sunağı';
                    } else if (xi === 4 && yi === 2 && r === 0 && c === 0) {
                        role = 'temple'; name = 'Bellevue Şifa Merkezi';
                    } else if (xi === 1 && yi === 4 && r === 0 && c === 0) {
                        role = 'academy'; name = 'Midtown Büyü Kulesi';
                    } else if (roll < 0.08) role = 'market';
                    else if (roll < 0.12) role = 'academy';
                    else if (roll < 0.15) role = 'temple';
                    else if (roll < 0.17) role = 'shrine';

                    buildings.push(makeBuilding(bid++, poly, role, name));
                }
            }
        }
    }

    return {
        id: 'manhattan',
        name: 'Manhattan — Midtown Izgara',
        tag: 'GENİŞ BULVARLAR • ZOR',
        desc: 'Geniş caddeler, dikey gökdelen blokları ve Central Park. Çapraz ateş kuleleri ve hızlı şövalye müdahalesi şart!',
        waters,
        parks,
        roads,
        bridges,
        buildings,
        suggestedOutbreaks: [
            { x: 1420, y: 915 },  // East Midtown
            { x: 220, y: 1085 },  // South-west
            { x: 1420, y: 80 },   // North-east
            { x: 680, y: 1085 }   // South central
        ],
        suggestedSanctuary: { x: 690, y: 240 } // Inside Central Park!
    };
}

// ============================================================================
// PRESET 4: TOKYO — Shibuya Kavşağı & Nehir
// ============================================================================
function buildTokyoPreset() {
    const rng = mulberry32(2099);
    const waters = [
        // Shibuya / Meguro river canal along the eastern quarter
        [
            [1155, 0], [1235, 0], [1215, 360], [1265, 760], [1210, 1200],
            [1125, 1200], [1180, 760], [1135, 360]
        ]
    ];

    const parks = [
        // Yoyogi / Miyashita Park green oasis (top-center)
        [[560, 55], [910, 55], [910, 235], [560, 235]],
        // Shibuya Scramble Crossing open hub
        [[545, 535], [765, 535], [765, 705], [545, 705]]
    ];

    const bridges = [
        { pts: [[1105, 255], [1265, 255]], width: 24, name: 'Kuzey Shibuya Köprüsü' },
        { pts: [[1135, 620], [1295, 620]], width: 28, name: 'Merkez Nehir Köprüsü' },
        { pts: [[1115, 975], [1275, 975]], width: 24, name: 'Güney Meguro Köprüsü' }
    ];

    const roads = [
        // Iconic radiating Shibuya Scramble avenues!
        { pts: [[40, 280], [655, 620], [1145, 975]], width: 26 },
        { pts: [[40, 960], [655, 620], [1135, 255]], width: 26 },
        { pts: [[40, 620], [1145, 620]], width: 28 },
        { pts: [[1245, 255], [1560, 255]], width: 22 },
        { pts: [[1265, 620], [1560, 620]], width: 24 },
        { pts: [[1240, 975], [1560, 975]], width: 22 },
        // Vertical corridors
        { pts: [[260, 35], [260, 1165]], width: 22 },
        { pts: [[655, 235], [655, 1165]], width: 26 },
        { pts: [[980, 35], [980, 1165]], width: 20 },
        { pts: [[1410, 35], [1410, 1165]], width: 22 }
    ];

    const allAvoidLines = [...roads, ...bridges];
    const buildings = [];
    let bid = 1;

    const landmarks = [
        { x: 435, y: 455, w: 78, h: 56, role: 'market', name: 'Shibuya 109 Ticaret Kulesi' },
        { x: 805, y: 465, w: 82, h: 56, role: 'academy', name: 'Tokyo Büyü Enstitüsü' },
        { x: 445, y: 735, w: 76, h: 56, role: 'temple', name: 'Kızılhaç Şifa Tapınağı' },
        { x: 795, y: 740, w: 82, h: 60, role: 'shrine', name: 'Meiji Kadim Sunağı' },
        { x: 1300, y: 445, w: 74, h: 64, role: 'shrine', name: 'Doğu Nehir Tapınağı' }
    ];
    for (const lm of landmarks) {
        buildings.push(makeBuilding(bid++, rectPoly(lm.x, lm.y, lm.w, lm.h), lm.role, lm.name));
    }

    for (let gy = 44; gy < WORLD_H - 44; gy += 44) {
        for (let gx = 44; gx < WORLD_W - 44; gx += 48) {
            const x = gx + (rng() - 0.5) * 10;
            const y = gy + (rng() - 0.5) * 10;
            const w = 22 + rng() * 24;
            const h = 20 + rng() * 22;
            const poly = rng() < 0.28 ? lShapePoly(x, y, w, h, w * 0.42, h * 0.42) : rectPoly(x, y, w, h);
            if (polyHitsWaterOrPark(poly, waters, parks)) continue;
            if (pointNearAnyPolyline(x + w * 0.5, y + h * 0.5, allAvoidLines, Math.max(w, h) * 0.5 + 3)) continue;
            let overlaps = false;
            const cx = x + w * 0.5, cy = y + h * 0.5, r = Math.hypot(w, h) * 0.5 + 3;
            for (const b of buildings) {
                if (Math.hypot(b.cx - cx, b.cy - cy) < b.radius + r * 0.85) { overlaps = true; break; }
            }
            if (overlaps) continue;
            const roll = rng();
            let role = 'standard';
            if (roll < 0.08) role = 'market';
            else if (roll < 0.12) role = 'academy';
            else if (roll < 0.15) role = 'temple';
            else if (roll < 0.18) role = 'shrine';
            buildings.push(makeBuilding(bid++, poly, role));
        }
    }

    return {
        id: 'tokyo',
        name: 'Tokyo — Shibuya Kavşağı',
        tag: 'ÇAPRAZ KAOS & NEHİR',
        desc: '6 yönlü dev Shibuya kavşağı, doğu nehri ve 3 köprü! Merkezi çapraz ateşle tut ya da nehir arkasına çekil.',
        waters,
        parks,
        roads,
        bridges,
        buildings,
        suggestedOutbreaks: [
            { x: 110, y: 295 },   // NW diagonal
            { x: 110, y: 945 },   // SW diagonal
            { x: 1410, y: 120 },  // NE across river
            { x: 1410, y: 1080 }  // SE across river
        ],
        suggestedSanctuary: { x: 735, y: 145 } // Yoyogi Park!
    };
}

export const OFFLINE_PRESETS = [
    {
        id: 'istanbul',
        name: 'İstanbul — Haliç & Yarımada',
        tag: 'KÖPRÜ & DARBOĞAZ',
        desc: 'Haliç kıyısı, iki kritik köprü, Kapalıçarşı ve yoğun tarihi sokaklar.',
        build: buildIstanbulPreset
    },
    {
        id: 'venice',
        name: 'Venedik — Büyük Kanal',
        tag: 'ADALAR & 5 KÖPRÜ',
        desc: 'Kanallarla 4 adaya bölünmüş şehir. 5 dar taş köprüyü tut ve adaları koru!',
        build: buildVenicePreset
    },
    {
        id: 'manhattan',
        name: 'Manhattan — Midtown Izgara',
        tag: 'GENİŞ BULVARLAR • ZOR',
        desc: 'Geniş caddeler, gökdelen blokları ve Central Park sığınağı.',
        build: buildManhattanPreset
    },
    {
        id: 'tokyo',
        name: 'Tokyo — Shibuya Kavşağı',
        tag: 'ÇAPRAZ KAOS & NEHİR',
        desc: '6 yönlü dev Shibuya kavşağı, doğu nehri ve 3 kritik köprü!',
        build: buildTokyoPreset
    }
];
