// js/map/navGrid.js — 2D Navigation Grid Rasterizer + Fast BFS/Dijkstra Flow Fields

import {
    WORLD_W, WORLD_H, GRID_CELL, GRID_W, GRID_H,
    CELL_OPEN, CELL_BUILDING, CELL_WATER, CELL_BRIDGE, CELL_WALL, CELL_GATE, CELL_ROAD
} from '../config.js';

export function pointInPolygon(px, py, poly) {
    if (!poly || poly.length < 3) return false;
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

export function polygonAreaAndCentroid(poly) {
    if (!poly || poly.length < 3) {
        return { area: 0, cx: 0, cy: 0, bbox: { minX: 0, maxX: 0, minY: 0, maxY: 0 } };
    }
    let signed2 = 0, cxAcc = 0, cyAcc = 0;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
        const [x0, y0] = poly[i];
        const [x1, y1] = poly[(i + 1) % n];
        if (x0 < minX) minX = x0;
        if (x0 > maxX) maxX = x0;
        if (y0 < minY) minY = y0;
        if (y0 > maxY) maxY = y0;
        const cross = x0 * y1 - x1 * y0;
        signed2 += cross;
        cxAcc += (x0 + x1) * cross;
        cyAcc += (y0 + y1) * cross;
    }
    const area = Math.abs(signed2) * 0.5;
    let cx, cy;
    if (Math.abs(signed2) > 1e-5) {
        cx = cxAcc / (3 * signed2);
        cy = cyAcc / (3 * signed2);
    } else {
        cx = (minX + maxX) * 0.5;
        cy = (minY + maxY) * 0.5;
    }
    return { area, cx, cy, bbox: { minX, maxX, minY, maxY } };
}

function _perpDist(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return Math.hypot(p[0] - a[0], p[1] - a[1]);
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function _rdp(pts, eps) {
    if (pts.length <= 2) return pts;
    let maxD = 0, idx = 0;
    const first = pts[0], last = pts[pts.length - 1];
    for (let i = 1; i < pts.length - 1; i++) {
        const d = _perpDist(pts[i], first, last);
        if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > eps) {
        const left = _rdp(pts.slice(0, idx + 1), eps);
        const right = _rdp(pts.slice(idx), eps);
        return left.slice(0, -1).concat(right);
    }
    return [first, last];
}

export function simplifyPolygon(points, epsilon = 6) {
    if (!points || points.length <= 3) return points ? points.map(p => [p[0], p[1]]) : [];
    const simplified = _rdp(points, epsilon);
    // Drop closing duplicate if very close to start
    if (simplified.length > 3) {
        const first = simplified[0];
        const last = simplified[simplified.length - 1];
        if (Math.hypot(first[0] - last[0], first[1] - last[1]) < epsilon * 1.4) {
            simplified.pop();
        }
    }
    return simplified;
}

export function makeDistrictPolygon(cx, cy, radius = 64) {
    // Chamfered tactical octagonal district around starter landmark
    const pts = [];
    const sides = 8;
    for (let i = 0; i < sides; i++) {
        const ang = (i / sides) * Math.PI * 2 + Math.PI / 8;
        const r = radius * (i % 2 === 0 ? 1.04 : 0.94);
        pts.push([
            Math.max(12, Math.min(WORLD_W - 12, cx + Math.cos(ang) * r)),
            Math.max(12, Math.min(WORLD_H - 12, cy + Math.sin(ang) * r))
        ]);
    }
    return pts;
}

export function distPointToPolyEdges(px, py, poly) {
    if (!poly || poly.length < 2) return Infinity;
    let minD = Infinity;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
        const d = _perpDist([px, py], poly[i], poly[(i + 1) % n]);
        if (d < minD) minD = d;
    }
    return minD;
}

export class NavGrid {
    constructor() {
        const size = GRID_W * GRID_H;
        this.baseCells = new Uint8Array(size);    // Static terrain (water, buildings, bridges, roads)
        this.cells = new Uint8Array(size);        // Dynamic terrain (+ player walls & gates)
        this.buildingAtCell = new Int16Array(size); // -1 or building index
        this.wallIdAtCell = new Int16Array(size);   // -1 or wall/gate object index

        // Flow Field 1: Civilians -> Nearest Sanctuary (passes through Gates, avoids Walls/Water/Buildings)
        this.evacDist = new Int32Array(size);
        this.evacDirX = new Float32Array(size);
        this.evacDirY = new Float32Array(size);

        // Flow Field 2: Zombies -> Sanctuaries / Active Civilian Centers (can push into Walls/Gates to smash them!)
        this.zombieDist = new Int32Array(size);
        this.zombieDirX = new Float32Array(size);
        this.zombieDirY = new Float32Array(size);

        // Reusable BFS circular queue
        this._queue = new Int32Array(size * 2);
        this.mapData = null;
    }

    idx(gx, gy) {
        return gy * GRID_W + gx;
    }

    worldToGrid(wx, wy) {
        const gx = Math.max(0, Math.min(GRID_W - 1, Math.floor(wx / GRID_CELL)));
        const gy = Math.max(0, Math.min(GRID_H - 1, Math.floor(wy / GRID_CELL)));
        return { gx, gy };
    }

    buildFromMap(mapData) {
        this.mapData = mapData;
        for (const br of mapData.bridges) br.collapsed = false;
        this._rebakeBaseCells();
        this.resetDynamicWalls();
    }

    _rebakeBaseCells() {
        const mapData = this.mapData;
        this.baseCells.fill(CELL_OPEN);
        this.buildingAtCell.fill(-1);
        this.wallIdAtCell.fill(-1);

        // 1. Rasterize Roads (slightly preferred path)
        for (const r of mapData.roads) {
            this._rasterizePolyline(r.pts, r.width * 0.5, CELL_ROAD, -1);
        }

        // 2. Rasterize Water (impassable)
        for (const poly of mapData.waters) {
            this._rasterizePolygon(poly, CELL_WATER, -1);
        }

        // 3. Rasterize INTACT Bridges OVER Water (passable!)
        for (const br of mapData.bridges) {
            if (!br.collapsed) {
                this._rasterizePolyline(br.pts, br.width * 0.55, CELL_BRIDGE, -1);
            }
        }

        // 4. Rasterize Buildings (impassable + index lookup)
        for (let bi = 0; bi < mapData.buildings.length; bi++) {
            this._rasterizePolygon(mapData.buildings[bi].poly, CELL_BUILDING, bi);
        }
    }

    collapseBridgesInRadius(wx, wy, radius) {
        if (!this.mapData) return [];
        const collapsed = [];
        for (const br of this.mapData.bridges) {
            if (br.collapsed || !br.pts || br.pts.length < 2) continue;
            // Check distance to bridge midpoint or segments
            let hit = false;
            for (let i = 0; i < br.pts.length - 1; i++) {
                const [x1, y1] = br.pts[i];
                const [x2, y2] = br.pts[i + 1];
                const mx = (x1 + x2) * 0.5;
                const my = (y1 + y2) * 0.5;
                if (Math.hypot(wx - mx, wy - my) <= radius + 16) {
                    hit = true;
                    break;
                }
            }
            if (hit) {
                br.collapsed = true;
                collapsed.push(br);
            }
        }
        if (collapsed.length > 0) {
            this._rebakeBaseCells();
        }
        return collapsed;
    }

    isWaterAt(wx, wy) {
        const gx = Math.floor(wx / GRID_CELL);
        const gy = Math.floor(wy / GRID_CELL);
        if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) return false;
        return this.cells[gy * GRID_W + gx] === CELL_WATER;
    }

    isZombieCellReachable(wx, wy) {
        const gx = Math.max(0, Math.min(GRID_W - 1, (wx / GRID_CELL) | 0));
        const gy = Math.max(0, Math.min(GRID_H - 1, (wy / GRID_CELL) | 0));
        return this.zombieDist[gy * GRID_W + gx] < 0x3fffffff;
    }

    resetDynamicWalls() {
        this.cells.set(this.baseCells);
        this.wallIdAtCell.fill(-1);
    }

    applyWallsAndGates(walls) {
        this.cells.set(this.baseCells);
        this.wallIdAtCell.fill(-1);

        for (let i = 0; i < walls.length; i++) {
            const w = walls[i];
            if (w.hp <= 0) continue;
            const cellType = w.isGate ? CELL_GATE : CELL_WALL;
            const steps = Math.max(1, Math.ceil(Math.hypot(w.x2 - w.x1, w.y2 - w.y1) / (GRID_CELL * 0.5)));
            for (let s = 0; s <= steps; s++) {
                const t = s / steps;
                const wx = w.x1 + (w.x2 - w.x1) * t;
                const wy = w.y1 + (w.y2 - w.y1) * t;
                const { gx, gy } = this.worldToGrid(wx, wy);
                // Thicken gates/walls slightly so zombies cannot diagonally slip through
                for (let oy = -0; oy <= 0; oy++) {
                    const id = this.idx(gx, gy);
                    const base = this.baseCells[id];
                    if (base !== CELL_BUILDING && base !== CELL_WATER) {
                        this.cells[id] = cellType;
                        this.wallIdAtCell[id] = i;
                    }
                }
                // Fill diagonal step neighbor to prevent corner clipping
                if (s > 0) {
                    const prevT = (s - 1) / steps;
                    const p = this.worldToGrid(w.x1 + (w.x2 - w.x1) * prevT, w.y1 + (w.y2 - w.y1) * prevT);
                    if (p.gx !== gx && p.gy !== gy) {
                        const diagId = this.idx(p.gx, gy);
                        if (this.baseCells[diagId] !== CELL_BUILDING && this.baseCells[diagId] !== CELL_WATER) {
                            this.cells[diagId] = cellType;
                            this.wallIdAtCell[diagId] = i;
                        }
                    }
                }
            }
        }
    }

    isWalkableStatic(gx, gy) {
        if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) return false;
        const c = this.baseCells[gy * GRID_W + gx];
        return c === CELL_OPEN || c === CELL_ROAD || c === CELL_BRIDGE;
    }

    isWalkableForCivilian(wx, wy) {
        const gx = Math.floor(wx / GRID_CELL);
        const gy = Math.floor(wy / GRID_CELL);
        if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) return false;
        const c = this.cells[gy * GRID_W + gx];
        return c === CELL_OPEN || c === CELL_ROAD || c === CELL_BRIDGE || c === CELL_GATE;
    }

    isWalkableForZombie(wx, wy) {
        const gx = Math.floor(wx / GRID_CELL);
        const gy = Math.floor(wy / GRID_CELL);
        if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) return false;
        const c = this.cells[gy * GRID_W + gx];
        return c === CELL_OPEN || c === CELL_ROAD || c === CELL_BRIDGE;
    }

    getWallIndexAt(wx, wy) {
        const gx = Math.floor(wx / GRID_CELL);
        const gy = Math.floor(wy / GRID_CELL);
        if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) return -1;
        return this.wallIdAtCell[gy * GRID_W + gx];
    }

    findBuildingAt(wx, wy) {
        if (!this.mapData) return null;
        const gx = Math.floor(wx / GRID_CELL);
        const gy = Math.floor(wy / GRID_CELL);
        if (gx >= 0 && gx < GRID_W && gy >= 0 && gy < GRID_H) {
            const bi = this.buildingAtCell[gy * GRID_W + gx];
            if (bi !== -1) return this.mapData.buildings[bi];
        }
        // Precise fallback point-in-polygon check
        for (const b of this.mapData.buildings) {
            if (wx >= b.minX && wx <= b.maxX && wy >= b.minY && wy <= b.maxY) {
                if (this._pointInPoly(wx, wy, b.poly)) return b;
            }
        }
        return null;
    }

    findNearestWalkablePoint(wx, wy, maxRadiusCells = 24) {
        const start = this.worldToGrid(wx, wy);
        if (this.isWalkableStatic(start.gx, start.gy)) {
            return { x: (start.gx + 0.5) * GRID_CELL, y: (start.gy + 0.5) * GRID_CELL };
        }
        for (let r = 1; r <= maxRadiusCells; r++) {
            for (let dy = -r; dy <= r; dy++) {
                for (let dx = -r; dx <= r; dx++) {
                    if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
                    const gx = start.gx + dx;
                    const gy = start.gy + dy;
                    if (this.isWalkableStatic(gx, gy)) {
                        return { x: (gx + 0.5) * GRID_CELL, y: (gy + 0.5) * GRID_CELL };
                    }
                }
            }
        }
        return { x: WORLD_W * 0.5, y: WORLD_H * 0.5 };
    }

    // Recompute both Evacuation and Zombie Flow Fields (~1-2ms total)
    recomputeFlowFields(sanctuaries, fallbackTargets = []) {
        // 1. Civilian Evac Flow Field -> targets are sanctuaries (walkable through gates)
        const evacGoals = sanctuaries.length > 0 ? sanctuaries : fallbackTargets;
        this._computeField(evacGoals, this.evacDist, this.evacDirX, this.evacDirY, false);

        // 2. Zombie Horde Flow Field -> targets are sanctuaries + fallback civilian hubs,
        //    walls & gates are traversable with high penalty so zombies walk right up to walls and bash them!
        const zGoals = sanctuaries.length > 0 ? [...sanctuaries, ...fallbackTargets] : fallbackTargets;
        this._computeField(zGoals, this.zombieDist, this.zombieDirX, this.zombieDirY, true);
    }

    _computeField(goals, distArr, dirXArr, dirYArr, allowBashWalls) {
        const size = GRID_W * GRID_H;
        const INF = 0x3fffffff;
        distArr.fill(INF);
        dirXArr.fill(0);
        dirYArr.fill(0);

        if (!goals || goals.length === 0) return;

        // Bucketed/dial-like multi-source BFS (or 0-1/weighted queue via ring buffer)
        let head = 0, tail = 0;
        const q = this._queue;
        const qLen = q.length;

        for (const g of goals) {
            let seeded = 0;
            if (g.poly && g.poly.length >= 3 && g.bbox) {
                const minGx = Math.max(0, Math.floor(g.bbox.minX / GRID_CELL));
                const maxGx = Math.min(GRID_W - 1, Math.ceil(g.bbox.maxX / GRID_CELL));
                const minGy = Math.max(0, Math.floor(g.bbox.minY / GRID_CELL));
                const maxGy = Math.min(GRID_H - 1, Math.ceil(g.bbox.maxY / GRID_CELL));
                for (let gy = minGy; gy <= maxGy; gy++) {
                    const wy = (gy + 0.5) * GRID_CELL;
                    const rowOff = gy * GRID_W;
                    for (let gx = minGx; gx <= maxGx; gx++) {
                        const id = rowOff + gx;
                        const c = this.cells[id];
                        if (c === CELL_BUILDING || c === CELL_WATER) continue;
                        const wx = (gx + 0.5) * GRID_CELL;
                        if (pointInPolygon(wx, wy, g.poly)) {
                            if (distArr[id] > 0) {
                                distArr[id] = 0;
                                q[tail] = id;
                                tail = (tail + 1) % qLen;
                            }
                            seeded++;
                        }
                    }
                }
            }
            if (seeded === 0) {
                const { gx, gy } = this.worldToGrid(g.x, g.y);
                for (let oy = -1; oy <= 1; oy++) {
                    for (let ox = -1; ox <= 1; ox++) {
                        const nx = gx + ox, ny = gy + oy;
                        if (nx < 0 || nx >= GRID_W || ny < 0 || ny >= GRID_H) continue;
                        const id = ny * GRID_W + nx;
                        const c = this.cells[id];
                        if (c === CELL_BUILDING || c === CELL_WATER) continue;
                        if (distArr[id] > 0) {
                            distArr[id] = 0;
                            q[tail] = id;
                            tail = (tail + 1) % qLen;
                        }
                    }
                }
            }
        }

        const dirs = [
            [1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10],
            [1, 1, 14], [-1, 1, 14], [1, -1, 14], [-1, -1, 14]
        ];

        while (head !== tail) {
            const curr = q[head];
            head = (head + 1) % qLen;
            const d0 = distArr[curr];
            const cx = curr % GRID_W;
            const cy = (curr / GRID_W) | 0;

            for (let k = 0; k < 8; k++) {
                const nx = cx + dirs[k][0];
                const ny = cy + dirs[k][1];
                if (nx < 0 || nx >= GRID_W || ny < 0 || ny >= GRID_H) continue;

                const nid = ny * GRID_W + nx;
                const cell = this.cells[nid];
                if (cell === CELL_BUILDING || cell === CELL_WATER) continue;

                let stepCost = dirs[k][2];
                if (cell === CELL_WALL) {
                    if (!allowBashWalls) continue;
                    stepCost = 220; // Zombies prefer open streets/bridges, but bash walls if blocked!
                } else if (cell === CELL_GATE) {
                    stepCost = allowBashWalls ? 140 : dirs[k][2]; // Civilians pass freely; zombies bash gates!
                } else if (cell === CELL_ROAD || cell === CELL_BRIDGE) {
                    stepCost = (stepCost * 0.85) | 0;
                }

                // Prevent diagonal corner cutting across walls/buildings
                if (k >= 4) {
                    const cA = this.cells[cy * GRID_W + nx];
                    const cB = this.cells[ny * GRID_W + cx];
                    if (cA === CELL_BUILDING || cB === CELL_BUILDING || cA === CELL_WATER || cB === CELL_WATER) continue;
                    if (!allowBashWalls && (cA === CELL_WALL || cB === CELL_WALL)) continue;
                }

                const nd = d0 + stepCost;
                if (nd < distArr[nid]) {
                    distArr[nid] = nd;
                    q[tail] = nid;
                    tail = (tail + 1) % qLen;
                }
            }
        }

        // Convert distance field into smooth unit direction vectors
        for (let y = 0; y < GRID_H; y++) {
            for (let x = 0; x < GRID_W; x++) {
                const id = y * GRID_W + x;
                const d = distArr[id];
                if (d === 0 || d >= INF) continue;

                let bestD = d;
                let bx = 0, by = 0;
                for (let k = 0; k < 8; k++) {
                    const nx = x + dirs[k][0];
                    const ny = y + dirs[k][1];
                    if (nx < 0 || nx >= GRID_W || ny < 0 || ny >= GRID_H) continue;
                    const nid = ny * GRID_W + nx;
                    const nd = distArr[nid];
                    if (nd < bestD) {
                        bestD = nd;
                        bx = dirs[k][0];
                        by = dirs[k][1];
                    }
                }
                const len = Math.hypot(bx, by);
                if (len > 0) {
                    dirXArr[id] = bx / len;
                    dirYArr[id] = by / len;
                }
            }
        }
    }

    // --- Rasterization helpers ---
    _rasterizePolygon(poly, cellType, buildingIndex) {
        let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
        for (const [x, y] of poly) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
        }
        const gx0 = Math.max(0, Math.floor(minX / GRID_CELL));
        const gx1 = Math.min(GRID_W - 1, Math.ceil(maxX / GRID_CELL));
        const gy0 = Math.max(0, Math.floor(minY / GRID_CELL));
        const gy1 = Math.min(GRID_H - 1, Math.ceil(maxY / GRID_CELL));

        for (let gy = gy0; gy <= gy1; gy++) {
            const wy = (gy + 0.5) * GRID_CELL;
            for (let gx = gx0; gx <= gx1; gx++) {
                const wx = (gx + 0.5) * GRID_CELL;
                if (this._pointInPoly(wx, wy, poly)) {
                    const id = gy * GRID_W + gx;
                    this.baseCells[id] = cellType;
                    if (buildingIndex !== -1) this.buildingAtCell[id] = buildingIndex;
                }
            }
        }
    }

    _rasterizePolyline(pts, halfWidth, cellType, buildingIndex) {
        const radCells = Math.max(1, Math.ceil(halfWidth / GRID_CELL));
        for (let i = 0; i < pts.length - 1; i++) {
            const [x1, y1] = pts[i];
            const [x2, y2] = pts[i + 1];
            const dist = Math.hypot(x2 - x1, y2 - y1);
            const steps = Math.max(1, Math.ceil(dist / (GRID_CELL * 0.6)));
            for (let s = 0; s <= steps; s++) {
                const t = s / steps;
                const cx = Math.floor((x1 + (x2 - x1) * t) / GRID_CELL);
                const cy = Math.floor((y1 + (y2 - y1) * t) / GRID_CELL);
                for (let oy = -radCells; oy <= radCells; oy++) {
                    for (let ox = -radCells; ox <= radCells; ox++) {
                        if (ox * ox + oy * oy > radCells * radCells + 0.5) continue;
                        const gx = cx + ox, gy = cy + oy;
                        if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) continue;
                        const id = gy * GRID_W + gx;
                        this.baseCells[id] = cellType;
                        if (buildingIndex !== -1) this.buildingAtCell[id] = buildingIndex;
                    }
                }
            }
        }
    }

    _pointInPoly(px, py, poly) {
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
}
