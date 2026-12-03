// js/render/mapCanvas.js — High-DPI Offscreen Static City Map Renderer (Cached for 60 FPS Pan/Zoom)

import { WORLD_W, WORLD_H, BUILDING_ROLES } from '../config.js';

const CACHE_SCALE = 1.5; // 2400 x 1800 crisp cached city map

export class MapCanvasRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.offscreen = document.createElement('canvas');
        this.offscreen.width = WORLD_W * CACHE_SCALE;
        this.offscreen.height = WORLD_H * CACHE_SCALE;
        this.offCtx = this.offscreen.getContext('2d');
        this.hasMap = false;
    }

    resize(w, h, dpr) {
        this.canvas.width = Math.floor(w * dpr);
        this.canvas.height = Math.floor(h * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    bakeMap(mapData) {
        const ctx = this.offCtx;
        ctx.save();
        ctx.scale(CACHE_SCALE, CACHE_SCALE);

        // 1. Cartographic obsidian-slate urban ground
        ctx.fillStyle = '#171b21';
        ctx.fillRect(0, 0, WORLD_W, WORLD_H);

        // Subtle topographic contour grid (very quiet, non-distracting)
        ctx.strokeStyle = 'rgba(255, 245, 220, 0.022)';
        ctx.lineWidth = 1;
        for (let x = 0; x <= WORLD_W; x += 100) {
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, WORLD_H); ctx.stroke();
        }
        for (let y = 0; y <= WORLD_H; y += 100) {
            ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WORLD_W, y); ctx.stroke();
        }

        // 2. Parks & Plazas (muted sage green)
        for (const poly of mapData.parks) {
            this._tracePoly(ctx, poly);
            ctx.fillStyle = '#1c2b24';
            ctx.fill();
            ctx.strokeStyle = 'rgba(82, 196, 138, 0.18)';
            ctx.lineWidth = 1.5;
            ctx.stroke();
        }

        // 3. Roads (asphalt slate with subtle center edge)
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const r of mapData.roads) {
            this._traceLine(ctx, r.pts);
            ctx.strokeStyle = '#1f252e';
            ctx.lineWidth = r.width + 3;
            ctx.stroke();

            ctx.strokeStyle = '#252c36';
            ctx.lineWidth = r.width;
            ctx.stroke();
        }

        // 4. Water (deep slate-teal rivers & canals)
        for (const poly of mapData.waters) {
            this._tracePoly(ctx, poly);
            ctx.fillStyle = '#142a3a';
            ctx.fill();
            ctx.strokeStyle = '#254a63';
            ctx.lineWidth = 3;
            ctx.stroke();
        }

        // 5. Bridges OVER Water (warm stone decks with side rails; collapsed bridges render as broken stubs!)
        for (const br of mapData.bridges) {
            if (br.collapsed) {
                const pts = br.pts;
                if (pts && pts.length >= 2) {
                    const [x1, y1] = pts[0];
                    const [x2, y2] = pts[pts.length - 1];
                    const dx = x2 - x1, dy = y2 - y1;
                    // Draw short broken bridge piers on both shores
                    ctx.strokeStyle = '#4e4236';
                    ctx.lineWidth = br.width;
                    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 + dx * 0.14, y1 + dy * 0.14); ctx.stroke();
                    ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x2 - dx * 0.14, y2 - dy * 0.14); ctx.stroke();

                    ctx.strokeStyle = 'rgba(224, 77, 66, 0.35)';
                    ctx.lineWidth = 2;
                    ctx.setLineDash([5, 6]);
                    ctx.beginPath(); ctx.moveTo(x1 + dx * 0.16, y1 + dy * 0.16); ctx.lineTo(x2 - dx * 0.16, y2 - dy * 0.16); ctx.stroke();
                    ctx.setLineDash([]);
                }
                continue;
            }
            this._traceLine(ctx, br.pts);
            ctx.strokeStyle = '#0d151d';
            ctx.lineWidth = br.width + 8;
            ctx.stroke();

            ctx.strokeStyle = '#5a5040';
            ctx.lineWidth = br.width + 2;
            ctx.stroke();

            ctx.strokeStyle = '#3b3936';
            ctx.lineWidth = br.width - 3;
            ctx.stroke();
        }

        // 6. Buildings (Architectural drop-shadows + crisp polygons colored by OSM role)
        // Shadow pass
        ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        for (const b of mapData.buildings) {
            ctx.save();
            ctx.translate(4, 5);
            this._tracePoly(ctx, b.poly);
            ctx.fill();
            ctx.restore();
        }

        // Fill & Stroke pass
        for (const b of mapData.buildings) {
            const role = BUILDING_ROLES[b.role] || BUILDING_ROLES.standard;
            this._tracePoly(ctx, b.poly);
            ctx.fillStyle = role.color;
            ctx.fill();
            ctx.strokeStyle = role.stroke;
            ctx.lineWidth = b.role === 'standard' ? 1.1 : 1.8;
            ctx.stroke();

            // Special role subtle rooftop emblem so players immediately spot Academies/Temples/Shrines
            if (b.role !== 'standard' && b.radius >= 14) {
                ctx.fillStyle = role.stroke;
                ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const sym = b.role === 'academy' ? '✦' : b.role === 'temple' ? '✚' : b.role === 'shrine' ? '◈' : '◆';
                ctx.fillText(sym, b.cx, b.cy);
            }
        }

        // Map border frame
        ctx.strokeStyle = 'rgba(212, 166, 74, 0.35)';
        ctx.lineWidth = 3;
        ctx.strokeRect(1.5, 1.5, WORLD_W - 3, WORLD_H - 3);

        ctx.restore();
        this.hasMap = true;
    }

    render(camera, shakeX = 0, shakeY = 0) {
        const ctx = this.ctx;
        const w = camera.viewW;
        const h = camera.viewH;

        ctx.fillStyle = '#0e1115';
        ctx.fillRect(0, 0, w, h);

        if (!this.hasMap) return;

        ctx.save();
        ctx.translate(w * 0.5 + shakeX, h * 0.5 + shakeY);
        ctx.scale(camera.zoom, camera.zoom);
        ctx.translate(-camera.x, -camera.y);

        ctx.drawImage(this.offscreen, 0, 0, WORLD_W, WORLD_H);
        ctx.restore();
    }

    _tracePoly(ctx, poly) {
        if (!poly || poly.length < 3) return;
        ctx.beginPath();
        ctx.moveTo(poly[0][0], poly[0][1]);
        for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
        ctx.closePath();
    }

    _traceLine(ctx, pts) {
        if (!pts || pts.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    }
}
