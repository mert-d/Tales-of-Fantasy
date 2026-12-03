// js/render/overlayCanvas.js — Crisp Canvas2D Tactical Overlay, Spells, Walls, Garrisons & Minimap

import {
    WORLD_W, WORLD_H, BUILDING_ROLES, GARRISON_SPECS, GARRISON_UPGRADES, SPELL_SPECS, COSTS,
    AGENT_CIVILIAN, AGENT_KNIGHT,
    AGENT_MUTANT_JUGGERNAUT, AGENT_MUTANT_STALKER, AGENT_MUTANT_BROOD, MUTANT_SPECS
} from '../config.js';
import { polygonAreaAndCentroid } from '../map/navGrid.js';

export class OverlayRenderer {
    constructor(canvas, minimapCanvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.miniCanvas = minimapCanvas;
        this.miniCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
        this.time = 0;
    }

    resize(w, h, dpr) {
        this.canvas.width = Math.floor(w * dpr);
        this.canvas.height = Math.floor(h * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    render(dt, engine, camera, uiState, shakeX = 0, shakeY = 0) {
        this.time += dt;
        const ctx = this.ctx;
        ctx.clearRect(0, 0, camera.viewW, camera.viewH);

        ctx.save();
        ctx.translate(camera.viewW * 0.5 + shakeX, camera.viewH * 0.5 + shakeY);
        ctx.scale(camera.zoom, camera.zoom);
        ctx.translate(-camera.x, -camera.y);

        // 0. Burning Ground Fire Zones
        this._drawFireZones(ctx, engine);

        // 1. Outbreak Rifts (pulsing crimson rings)
        this._drawOutbreakRifts(ctx, engine);

        // 2. Sanctuaries (glowing safe zones)
        this._drawSanctuaries(ctx, engine);

        // 3. Walls, Holy Gates & Runic Mines
        this._drawWalls(ctx, engine);
        this._drawMines(ctx, engine);

        // 4. Building Garrisons & Selected/Hovered Building Ranges
        this._drawGarrisons(ctx, engine, uiState);

        // 5. Knight Squad Rally Flags & Armored Evac Convoys
        this._drawKnightSquads(ctx, engine, uiState);
        this._drawConvoys(ctx, engine, uiState);

        // 5.5 Projectile Motion Trails & Evolving/Apex Mutant Overlays
        this._drawProjectileTrails(ctx, engine);
        this._drawMutantOverlays(ctx, engine);

        // 6. Active Dragons, Meteors & Effects
        this._drawEffects(ctx, engine);
        this._drawDragons(ctx, engine);
        this._drawMeteors(ctx, engine);

        // 7. Interactive Tool Previews
        this._drawToolPreview(ctx, engine, uiState);

        // 8. Floating Texts
        this._drawFloatingTexts(ctx, engine);

        ctx.restore();

        if (engine.screenFlash > 0) {
            ctx.fillStyle = `rgba(255, 224, 170, ${engine.screenFlash * 0.65})`;
            ctx.fillRect(0, 0, camera.viewW, camera.viewH);
        }
    }

    _drawFireZones(ctx, engine) {
        const flick = 0.85 + 0.15 * Math.sin(this.time * 16);
        for (const fz of engine.fireZones) {
            const alpha = Math.min(1, fz.life / 1.2) * 0.45 * flick;
            const grad = ctx.createRadialGradient(fz.x, fz.y, 2, fz.x, fz.y, fz.radius);
            grad.addColorStop(0, `rgba(255, 210, 90, ${alpha * 1.15})`);
            grad.addColorStop(0.55, `rgba(235, 98, 28, ${alpha})`);
            grad.addColorStop(1, 'rgba(200, 45, 20, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(fz.x, fz.y, fz.radius, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    _drawProjectileTrails(ctx, engine) {
        ctx.lineCap = 'round';
        for (const p of engine.projectiles) {
            ctx.beginPath();
            ctx.moveTo(p.prevX, p.prevY);
            ctx.lineTo(p.x, p.y);
            ctx.strokeStyle = p.color;
            ctx.globalAlpha = 0.72;
            ctx.lineWidth = p.type === 'archer' ? 1.5 : 2.6;
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    }

    _drawMutantOverlays(ctx, engine) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 6.5);
        const hi = engine.agentHighWater;
        const active = engine.active;
        const kind = engine.kind;
        const mutProg = engine.mutationProg;

        for (let i = 0; i < hi; i++) {
            if (!active[i]) continue;
            const k = kind[i];

            // Pre-mutation warning ring for zombies about to evolve (>68%)
            if (k !== AGENT_CIVILIAN && k !== AGENT_KNIGHT && !MUTANT_SPECS[k] && mutProg[i] >= 68) {
                const bx = engine.x[i], by = engine.y[i];
                ctx.beginPath();
                ctx.arc(bx, by, 6 + pulse * 3.5, 0, Math.PI * 2);
                ctx.strokeStyle = `rgba(255, 198, 92, ${0.4 + pulse * 0.45})`;
                ctx.lineWidth = 1.4;
                ctx.stroke();
                continue;
            }

            const spec = MUTANT_SPECS[k];
            if (!spec) continue;

            const bx = engine.x[i], by = engine.y[i];
            const ratio = Math.max(0, engine.hp[i] / engine.maxHp[i]);

            // Mutant pulsing aura ring
            ctx.beginPath();
            ctx.arc(bx, by, spec.radius + 4 + pulse * 3.5, 0, Math.PI * 2);
            ctx.strokeStyle = spec.auraColor;
            ctx.lineWidth = 2;
            ctx.stroke();

            // Floating HP bar
            const bw = 44, bh = 4.5;
            ctx.fillStyle = 'rgba(10, 12, 16, 0.9)';
            ctx.fillRect(bx - bw * 0.5 - 1, by - spec.radius - 13, bw + 2, bh + 2);
            ctx.fillStyle = spec.barColor;
            ctx.fillRect(bx - bw * 0.5, by - spec.radius - 12, bw * ratio, bh);

            // Strain label pill
            ctx.font = '700 8.5px "Plus Jakarta Sans", sans-serif';
            ctx.fillStyle = spec.textColor;
            ctx.textAlign = 'center';
            ctx.fillText(spec.name, bx, by - spec.radius - 18);
        }
    }

    _drawOutbreakRifts(ctx, engine) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 4.5);
        for (let i = 0; i < engine.outbreakRifts.length; i++) {
            const r = engine.outbreakRifts[i];
            const rad = 22 + pulse * 14;

            ctx.beginPath();
            ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(224, 77, 66, ${0.14 + pulse * 0.14})`;
            ctx.fill();
            ctx.strokeStyle = `rgba(224, 77, 66, ${0.55 + pulse * 0.4})`;
            ctx.lineWidth = 2.2;
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(r.x, r.y, 9, 0, Math.PI * 2);
            ctx.fillStyle = '#e04d42';
            ctx.fill();

            if (engine.phase === 'prep') {
                const label = 'SALGIN BAŞLANGICI';
                ctx.font = '700 10.5px "Plus Jakarta Sans", sans-serif';
                const tw = ctx.measureText(label).width;
                const ly = r.y - rad - 14;
                ctx.fillStyle = 'rgba(14, 16, 20, 0.85)';
                ctx.fillRect(r.x - tw * 0.5 - 6, ly - 8, tw + 12, 16);
                ctx.fillStyle = '#ffd6d2';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(label, r.x, ly);
            }
        }
    }

    _drawSanctuaries(ctx, engine) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.2);
        for (const s of engine.sanctuaries) {
            if (s.poly && s.poly.length >= 3) {
                ctx.beginPath();
                ctx.moveTo(s.poly[0][0], s.poly[0][1]);
                for (let i = 1; i < s.poly.length; i++) {
                    ctx.lineTo(s.poly[i][0], s.poly[i][1]);
                }
                ctx.closePath();

                // Soft emerald-cyan tactical zone fill
                ctx.fillStyle = `rgba(82, 196, 138, ${0.13 + pulse * 0.04})`;
                ctx.fill();

                // Outer soft glow edge
                ctx.strokeStyle = `rgba(103, 199, 226, ${0.22 + pulse * 0.12})`;
                ctx.lineWidth = 6;
                ctx.lineJoin = 'round';
                ctx.stroke();

                // Crisp dashed tactical perimeter
                ctx.setLineDash([10, 6]);
                ctx.strokeStyle = `rgba(103, 199, 226, ${0.72 + pulse * 0.22})`;
                ctx.lineWidth = 2.2;
                ctx.stroke();
                ctx.setLineDash([]);

                // Corner boundary pins (for clean polygons)
                if (s.poly.length <= 28) {
                    ctx.fillStyle = '#52c48a';
                    ctx.strokeStyle = '#e9fff4';
                    ctx.lineWidth = 1.2;
                    for (let i = 0; i < s.poly.length; i++) {
                        ctx.beginPath();
                        ctx.arc(s.poly[i][0], s.poly[i][1], 3.1, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.stroke();
                    }
                }
            } else {
                const grad = ctx.createRadialGradient(s.x, s.y, 6, s.x, s.y, s.radius);
                grad.addColorStop(0, 'rgba(82, 196, 138, 0.24)');
                grad.addColorStop(0.75, 'rgba(103, 199, 226, 0.10)');
                grad.addColorStop(1, 'rgba(103, 199, 226, 0.0)');
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
                ctx.fill();
            }

            // Center emblem & label
            ctx.beginPath();
            ctx.arc(s.x, s.y, 5.5, 0, Math.PI * 2);
            ctx.fillStyle = '#52c48a';
            ctx.fill();
            ctx.strokeStyle = '#e9fff4';
            ctx.lineWidth = 1.4;
            ctx.stroke();

            const sLabel = 'KUTSAL SIĞINAK';
            ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
            const sw = ctx.measureText(sLabel).width;
            const sy = s.y - 18;
            ctx.fillStyle = 'rgba(14, 18, 22, 0.85)';
            ctx.fillRect(s.x - sw * 0.5 - 6, sy - 8, sw + 12, 15);
            ctx.fillStyle = '#d8f6ff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(sLabel, s.x, sy);
        }
    }

    _drawWalls(ctx, engine) {
        ctx.lineCap = 'round';
        for (const w of engine.walls) {
            const hpRatio = Math.max(0, w.hp / w.maxHp);
            ctx.beginPath();
            ctx.moveTo(w.x1, w.y1);
            ctx.lineTo(w.x2, w.y2);
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
            ctx.lineWidth = w.isGate ? 10 : 8;
            ctx.stroke();

            if (w.isGate) {
                ctx.strokeStyle = hpRatio < 0.4 ? '#e04d42' : '#52c48a';
                ctx.lineWidth = 5;
                ctx.setLineDash([6, 4]);
                ctx.stroke();
                ctx.setLineDash([]);

                ctx.fillStyle = '#e8c26d';
                ctx.beginPath(); ctx.arc(w.x1, w.y1, 4.2, 0, Math.PI * 2); ctx.fill();
                ctx.beginPath(); ctx.arc(w.x2, w.y2, 4.2, 0, Math.PI * 2); ctx.fill();
            } else {
                ctx.strokeStyle = hpRatio < 0.4 ? '#e04d42' : '#d4a64a';
                ctx.lineWidth = 5.2;
                ctx.stroke();

                ctx.strokeStyle = '#fff0c4';
                ctx.lineWidth = 1.4;
                ctx.stroke();
            }

            if (hpRatio < 0.99) {
                const mx = (w.x1 + w.x2) * 0.5;
                const my = (w.y1 + w.y2) * 0.5 - 10;
                ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
                ctx.fillRect(mx - 14, my, 28, 4);
                ctx.fillStyle = hpRatio > 0.5 ? '#52c48a' : hpRatio > 0.25 ? '#e87e38' : '#e04d42';
                ctx.fillRect(mx - 14, my, 28 * hpRatio, 4);
            }
        }
    }

    _drawGarrisons(ctx, engine, uiState) {
        const mods = engine.roguelite.mods;
        const hoveredB = uiState.hoveredBuilding;

        for (const gar of engine.garrisons) {
            const b = gar.building;
            const spec = GARRISON_SPECS[gar.type];
            const role = BUILDING_ROLES[b.role] || BUILDING_ROLES.standard;
            const up = gar.level > 1 ? GARRISON_UPGRADES[gar.level] : null;

            ctx.beginPath();
            ctx.moveTo(b.poly[0][0], b.poly[0][1]);
            for (let i = 1; i < b.poly.length; i++) ctx.lineTo(b.poly[i][0], b.poly[i][1]);
            ctx.closePath();
            ctx.fillStyle = `${spec.color}38`;
            ctx.fill();
            ctx.strokeStyle = gar.level >= 3 ? '#eec56f' : spec.color;
            ctx.lineWidth = gar.level >= 3 ? 2.8 : 2.2;
            ctx.stroke();

            // Unit medallion
            ctx.beginPath();
            ctx.arc(b.cx, b.cy, 11.5, 0, Math.PI * 2);
            ctx.fillStyle = '#14181f';
            ctx.fill();
            ctx.strokeStyle = gar.level >= 3 ? '#eec56f' : spec.color;
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.fillStyle = spec.color;
            ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(spec.glyph, b.cx, b.cy + 0.5);

            // Upgrade star chevrons above medallion
            if (gar.level > 1) {
                ctx.fillStyle = '#eec56f';
                ctx.font = '700 9px "Plus Jakarta Sans", sans-serif';
                ctx.fillText('★'.repeat(gar.level), b.cx, b.cy - 16);
            }

            // Show range ring if hovered or during prep
            if (hoveredB === b || (engine.phase === 'prep' && uiState.tool === gar.type)) {
                const preferredMatch = !role.preferred || role.preferred.includes(gar.type);
                let range = spec.range * (preferredMatch ? role.rangeMult : 1.0) * (up ? up.rangeMult : 1.0);
                if (gar.type === 'archer') range += mods.archerRange;
                if (gar.type === 'frost_mage') range += mods.frostAreaBonus * 0.5;

                ctx.beginPath();
                ctx.arc(b.cx, b.cy, range, 0, Math.PI * 2);
                ctx.fillStyle = `${spec.color}12`;
                ctx.fill();
                ctx.strokeStyle = `${spec.color}88`;
                ctx.lineWidth = 1.4;
                ctx.setLineDash([5, 5]);
                ctx.stroke();
                ctx.setLineDash([]);
            }
        }
    }

    _drawKnightSquads(ctx, engine, uiState) {
        for (const sq of engine.knightSquads) {
            const isSel = uiState.selectedSquadId === sq.id;
            ctx.beginPath();
            ctx.arc(sq.rallyX, sq.rallyY, isSel ? 18 : 12, 0, Math.PI * 2);
            ctx.strokeStyle = isSel ? '#eec56f' : 'rgba(91, 142, 242, 0.7)';
            ctx.lineWidth = isSel ? 2.2 : 1.4;
            ctx.setLineDash([4, 4]);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = isSel ? '#eec56f' : '#8ab4ff';
            ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('⚔', sq.rallyX, sq.rallyY);
        }
    }

    _drawMines(ctx, engine) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 5.2);
        for (const m of engine.mines) {
            // Subtle trigger radius ring
            ctx.beginPath();
            ctx.arc(m.x, m.y, 13 + pulse * 3, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(232, 126, 56, ${0.35 + pulse * 0.35})`;
            ctx.lineWidth = 1.4;
            ctx.stroke();

            // Glowing brass-ember diamond sigil
            ctx.save();
            ctx.translate(m.x, m.y);
            ctx.rotate(Math.PI * 0.25);
            ctx.fillStyle = '#201814';
            ctx.strokeStyle = '#ff9642';
            ctx.lineWidth = 1.8;
            ctx.fillRect(-5, -5, 10, 10);
            ctx.strokeRect(-5, -5, 10, 10);
            ctx.restore();

            ctx.beginPath();
            ctx.arc(m.x, m.y, 2.5, 0, Math.PI * 2);
            ctx.fillStyle = '#ffcf70';
            ctx.fill();
        }
    }

    _drawConvoys(ctx, engine, uiState) {
        for (const c of engine.convoys) {
            const isSel = uiState.selectedConvoyId === c.id;
            const hpRatio = Math.max(0, c.hp / c.maxHp);

            // Draw rally line if manually rallied
            if (c.rallyX !== null) {
                ctx.beginPath();
                ctx.moveTo(c.x, c.y);
                ctx.lineTo(c.rallyX, c.rallyY);
                ctx.strokeStyle = 'rgba(103, 199, 226, 0.45)';
                ctx.lineWidth = 1.4;
                ctx.setLineDash([4, 4]);
                ctx.stroke();
                ctx.setLineDash([]);
            }

            ctx.save();
            ctx.translate(c.x, c.y);
            ctx.rotate(c.angle || 0);

            // Selection halo
            if (isSel) {
                ctx.beginPath();
                ctx.arc(0, 0, 16, 0, Math.PI * 2);
                ctx.strokeStyle = '#eec56f';
                ctx.lineWidth = 2;
                ctx.stroke();
            }

            // Armored Holy Carriage hull
            ctx.fillStyle = '#182430';
            ctx.strokeStyle = c.state === 'return' ? '#52c48a' : '#67c7e2';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(-9, -6, 18, 12, 3);
            ctx.fill();
            ctx.stroke();

            // Golden roof stripe & front lamp
            ctx.fillStyle = '#eec56f';
            ctx.fillRect(-4, -2.5, 9, 5);
            ctx.fillStyle = '#e8fbff';
            ctx.fillRect(7, -3.5, 2.5, 7);

            ctx.restore();

            // Passenger count badge (e.g. "14/28")
            const badge = `${c.passengers}/${c.capacity}`;
            ctx.font = '700 8.5px "JetBrains Mono", monospace';
            const bw = ctx.measureText(badge).width + 8;
            ctx.fillStyle = 'rgba(12, 16, 20, 0.88)';
            ctx.fillRect(c.x - bw * 0.5, c.y - 20, bw, 12);
            ctx.fillStyle = c.passengers > 0 ? '#52c48a' : '#a8e8ff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(badge, c.x, c.y - 14);

            // HP bar if damaged
            if (hpRatio < 0.99) {
                ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
                ctx.fillRect(c.x - 12, c.y + 10, 24, 3.5);
                ctx.fillStyle = hpRatio > 0.5 ? '#52c48a' : '#e04d42';
                ctx.fillRect(c.x - 12, c.y + 10, 24 * hpRatio, 3.5);
            }
        }
    }

    _drawEffects(ctx, engine) {
        for (const e of engine.effects) {
            const t = 1 - (e.life / e.maxLife);
            const alpha = Math.max(0, 1 - t);

            if (e.type === 'ring' || e.type === 'frost_nova' || e.type === 'holy_ward') {
                const rad = e.r + (e.maxR - e.r) * t;
                ctx.beginPath();
                ctx.arc(e.x, e.y, rad, 0, Math.PI * 2);
                if (e.type === 'frost_nova') {
                    ctx.fillStyle = `rgba(122, 209, 255, ${alpha * 0.22})`;
                    ctx.fill();
                } else if (e.type === 'holy_ward') {
                    ctx.fillStyle = `rgba(243, 213, 134, ${alpha * 0.22})`;
                    ctx.fill();
                }
                ctx.strokeStyle = e.color;
                ctx.globalAlpha = alpha;
                ctx.lineWidth = (e.type === 'frost_nova' || e.type === 'holy_ward') ? 3.5 : 2;
                ctx.stroke();
                ctx.globalAlpha = 1;
            } else if (e.type === 'explosion' || e.type === 'meteor_blast') {
                const rad = e.r + (e.maxR - e.r) * Math.pow(t, 0.55);
                const grad = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, rad);
                grad.addColorStop(0, `rgba(255, 240, 180, ${alpha * 0.85})`);
                grad.addColorStop(0.5, `rgba(255, 120, 40, ${alpha * 0.55})`);
                grad.addColorStop(1, 'rgba(224, 77, 66, 0)');
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(e.x, e.y, rad, 0, Math.PI * 2);
                ctx.fill();
            } else if (e.type === 'infect' || e.type === 'slash') {
                const rad = e.r + (e.maxR - e.r) * t;
                ctx.beginPath();
                ctx.arc(e.x, e.y, rad, 0, Math.PI * 2);
                ctx.strokeStyle = e.color;
                ctx.globalAlpha = alpha;
                ctx.lineWidth = 1.6;
                ctx.stroke();
                ctx.globalAlpha = 1;
            } else if (e.type === 'bolt' || e.type === 'flame_beam') {
                ctx.beginPath();
                ctx.moveTo(e.x, e.y);
                if (e.type === 'bolt') {
                    const mx = (e.x + e.x2) * 0.5 + (Math.random() - 0.5) * 14;
                    const my = (e.y + e.y2) * 0.5 + (Math.random() - 0.5) * 14;
                    ctx.lineTo(mx, my);
                }
                ctx.lineTo(e.x2, e.y2);
                ctx.strokeStyle = e.color;
                ctx.globalAlpha = alpha;
                ctx.lineWidth = e.type === 'flame_beam' ? 7 : 2.2;
                ctx.stroke();
                ctx.globalAlpha = 1;
            }
        }
    }

    _drawDragons(ctx, engine) {
        for (const d of engine.dragons) {
            // Circling zone ring
            ctx.beginPath();
            ctx.arc(d.cx, d.cy, d.radius, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(232, 126, 56, 0.55)';
            ctx.lineWidth = 1.8;
            ctx.setLineDash([8, 6]);
            ctx.stroke();
            ctx.setLineDash([]);

            // Dragon body flying along orbit
            const px = d.cx + Math.cos(d.angle) * (d.radius * 0.78);
            const py = d.cy + Math.sin(d.angle) * (d.radius * 0.78);
            const heading = d.angle + Math.PI * 0.5;
            const wingFlap = Math.sin(this.time * 10) * 6;

            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(heading);

            // Ground shadow
            ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
            ctx.beginPath();
            ctx.ellipse(14, 18, 18, 9, 0, 0, Math.PI * 2);
            ctx.fill();

            // Stylized fantasy dragon silhouette (wings + body)
            ctx.fillStyle = '#e87e38';
            ctx.strokeStyle = '#ffe0a3';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(18, 0);                 // Snout
            ctx.lineTo(4, -5);
            ctx.lineTo(-4, -22 + wingFlap);    // Left wingtip
            ctx.lineTo(-10, -6);
            ctx.lineTo(-22, 0);                // Tail tip
            ctx.lineTo(-10, 6);
            ctx.lineTo(-4, 22 - wingFlap);     // Right wingtip
            ctx.lineTo(4, 5);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            ctx.restore();
        }
    }

    _drawMeteors(ctx, engine) {
        for (const m of engine.meteors) {
            const p = 1 - Math.max(0, m.delay / m.maxDelay);
            ctx.beginPath();
            ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(224, 77, 66, ${0.12 + p * 0.2})`;
            ctx.fill();
            ctx.strokeStyle = '#ff6b4a';
            ctx.lineWidth = 2.2;
            ctx.stroke();

            // Shrinking inner impact ring
            ctx.beginPath();
            ctx.arc(m.x, m.y, m.radius * (1 - p), 0, Math.PI * 2);
            ctx.strokeStyle = '#ffe29c';
            ctx.lineWidth = 2;
            ctx.stroke();
        }
    }

    _drawToolPreview(ctx, engine, uiState) {
        const { tool, mouseWorld, wallDragStart, wallChain, sanctuaryDraft, hoveredBuilding } = uiState;
        if (!mouseWorld) return;
        const { x, y } = mouseWorld;
        const mods = engine.roguelite.mods;

        if (tool === 'wall') {
            const snap = engine.findSnapWallEndpoint(x, y, 14);
            const tx = snap.x;
            const ty = snap.y;

            if (snap.snapped) {
                ctx.beginPath();
                ctx.arc(tx, ty, 8, 0, Math.PI * 2);
                ctx.strokeStyle = '#eec56f';
                ctx.lineWidth = 2;
                ctx.stroke();
            }

            const anchor = (wallChain && wallChain.length > 0)
                ? { x: wallChain[wallChain.length - 1][0], y: wallChain[wallChain.length - 1][1] }
                : wallDragStart;

            if (anchor) {
                const len = Math.hypot(tx - anchor.x, ty - anchor.y);
                const cost = Math.max(COSTS.wallMin, Math.round(len * COSTS.wallPerMeter * mods.wallCostMult));
                const canAfford = engine.gold >= cost;

                ctx.beginPath();
                ctx.moveTo(anchor.x, anchor.y);
                ctx.lineTo(tx, ty);
                ctx.strokeStyle = canAfford ? '#eec56f' : '#e04d42';
                ctx.lineWidth = 5;
                ctx.setLineDash([6, 4]);
                ctx.stroke();
                ctx.setLineDash([]);

                ctx.fillStyle = '#eec56f';
                ctx.beginPath(); ctx.arc(anchor.x, anchor.y, 4.5, 0, Math.PI * 2); ctx.fill();
                ctx.beginPath(); ctx.arc(tx, ty, 4, 0, Math.PI * 2); ctx.fill();

                if (len >= 10) {
                    const mx = (anchor.x + tx) * 0.5;
                    const my = (anchor.y + ty) * 0.5 - 15;
                    const badge = `${cost}◆`;
                    ctx.font = '700 11px "JetBrains Mono", monospace';
                    const bw = Math.max(48, ctx.measureText(badge).width + 14);
                    ctx.fillStyle = 'rgba(15, 18, 22, 0.92)';
                    ctx.fillRect(mx - bw * 0.5, my - 10, bw, 18);
                    ctx.fillStyle = canAfford ? '#eec56f' : '#ff7b72';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(badge, mx, my - 1);
                }
            } else {
                // Subtle crosshair before starting wall
                ctx.strokeStyle = 'rgba(238, 197, 111, 0.8)';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(tx - 8, ty); ctx.lineTo(tx + 8, ty);
                ctx.moveTo(tx, ty - 8); ctx.lineTo(tx, ty + 8);
                ctx.stroke();
            }
        } else if (tool === 'sanctuary') {
            const pts = sanctuaryDraft || [];
            if (pts.length === 0) {
                ctx.strokeStyle = '#67c7e2';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(x - 9, y); ctx.lineTo(x + 9, y);
                ctx.moveTo(x, y - 9); ctx.lineTo(x, y + 9);
                ctx.stroke();

                const tag = 'Sığınak Sınırı Çiz (Tıkla veya Basılı Tut)';
                ctx.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
                const tw = ctx.measureText(tag).width + 14;
                ctx.fillStyle = 'rgba(14, 18, 22, 0.88)';
                ctx.fillRect(x - tw * 0.5, y - 28, tw, 18);
                ctx.fillStyle = '#d8f6ff';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(tag, x, y - 19);
            } else {
                const closeSnap = pts.length >= 3 && Math.hypot(x - pts[0][0], y - pts[0][1]) <= 18;
                const previewPoly = closeSnap ? pts : [...pts, [x, y]];
                const { area } = previewPoly.length >= 3 ? polygonAreaAndCentroid(previewPoly) : { area: 0 };
                const cost = engine.calcSanctuaryPolygonCost(area);
                const validArea = area >= 1600;
                const canAfford = engine.gold >= cost;
                const isOk = (previewPoly.length < 3) || (validArea && canAfford);

                // Polygon fill preview
                if (previewPoly.length >= 3) {
                    ctx.beginPath();
                    ctx.moveTo(previewPoly[0][0], previewPoly[0][1]);
                    for (let i = 1; i < previewPoly.length; i++) {
                        ctx.lineTo(previewPoly[i][0], previewPoly[i][1]);
                    }
                    ctx.closePath();
                    ctx.fillStyle = isOk ? 'rgba(82, 196, 138, 0.20)' : 'rgba(224, 77, 66, 0.18)';
                    ctx.fill();
                }

                // Perimeter stroke
                ctx.beginPath();
                ctx.moveTo(pts[0][0], pts[0][1]);
                for (let i = 1; i < pts.length; i++) {
                    ctx.lineTo(pts[i][0], pts[i][1]);
                }
                ctx.lineTo(closeSnap ? pts[0][0] : x, closeSnap ? pts[0][1] : y);
                if (previewPoly.length >= 3) ctx.closePath();
                ctx.strokeStyle = isOk ? '#67c7e2' : '#ff7b72';
                ctx.lineWidth = 2.4;
                ctx.setLineDash([7, 5]);
                ctx.stroke();
                ctx.setLineDash([]);

                // Vertex pins
                for (let i = 0; i < pts.length; i++) {
                    ctx.beginPath();
                    ctx.arc(pts[i][0], pts[i][1], i === 0 ? 5.2 : 3.5, 0, Math.PI * 2);
                    ctx.fillStyle = (i === 0 && closeSnap) ? '#52c48a' : '#d8f6ff';
                    ctx.fill();
                    ctx.strokeStyle = '#111418';
                    ctx.lineWidth = 1.3;
                    ctx.stroke();
                }

                // Pulsing snap-to-close ring on vertex 0
                if (pts.length >= 3) {
                    const pulse = 0.5 + 0.5 * Math.sin(this.time * 7);
                    ctx.beginPath();
                    ctx.arc(pts[0][0], pts[0][1], closeSnap ? 14 : 10 + pulse * 3, 0, Math.PI * 2);
                    ctx.strokeStyle = closeSnap ? '#52c48a' : 'rgba(82, 196, 138, 0.7)';
                    ctx.lineWidth = closeSnap ? 2.6 : 1.6;
                    ctx.stroke();
                }

                // Floating cost/area pill near cursor
                let label;
                if (previewPoly.length < 3) {
                    label = `${pts.length} köşe • Devam et`;
                } else if (!validArea) {
                    label = 'Alan çok küçük';
                } else {
                    const kArea = (area / 1000).toFixed(1);
                    label = `${kArea}k m² • ${cost}◆${closeSnap ? ' (Kapat!)' : ''}`;
                }
                ctx.font = '700 11px "JetBrains Mono", monospace';
                const lw = ctx.measureText(label).width + 16;
                const lx = x;
                const ly = y - 22;
                ctx.fillStyle = 'rgba(14, 18, 22, 0.92)';
                ctx.fillRect(lx - lw * 0.5, ly - 10, lw, 19);
                ctx.fillStyle = isOk ? '#67c7e2' : '#ff7b72';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(label, lx, ly - 0.5);
            }
        } else if (tool === 'gate') {
            ctx.beginPath();
            ctx.moveTo(x - 15, y);
            ctx.lineTo(x + 15, y);
            ctx.strokeStyle = '#52c48a';
            ctx.lineWidth = 5;
            ctx.stroke();
        } else if (tool === 'mine') {
            const rad = 64 * mods.mineRadiusMult;
            ctx.beginPath();
            ctx.arc(x, y, rad, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(232, 126, 56, 0.14)';
            ctx.fill();
            ctx.strokeStyle = '#e87e38';
            ctx.lineWidth = 1.6;
            ctx.setLineDash([5, 5]);
            ctx.stroke();
            ctx.setLineDash([]);
        } else if (tool === 'convoy') {
            ctx.beginPath();
            ctx.arc(x, y, 22, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(103, 199, 226, 0.18)';
            ctx.fill();
            ctx.strokeStyle = '#67c7e2';
            ctx.lineWidth = 1.8;
            ctx.stroke();
        } else if (tool === 'ed_bridge' && wallDragStart) {
            ctx.beginPath();
            ctx.moveTo(wallDragStart.x, wallDragStart.y);
            ctx.lineTo(x, y);
            ctx.strokeStyle = '#eec56f';
            ctx.lineWidth = 22;
            ctx.globalAlpha = 0.45;
            ctx.stroke();
            ctx.globalAlpha = 1;
        } else if (tool === 'ed_building') {
            ctx.strokeStyle = '#eec56f';
            ctx.fillStyle = 'rgba(212, 166, 74, 0.16)';
            ctx.lineWidth = 1.8;
            ctx.fillRect(x - 22, y - 18, 44, 36);
            ctx.strokeRect(x - 22, y - 18, 44, 36);
        } else if (tool === 'ed_water') {
            ctx.beginPath();
            ctx.ellipse(x, y, 46, 37, 0, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(37, 74, 99, 0.45)';
            ctx.fill();
            ctx.strokeStyle = '#6cb8f0';
            ctx.lineWidth = 1.8;
            ctx.stroke();
        } else if (tool === 'ed_rift') {
            ctx.beginPath();
            ctx.arc(x, y, 24, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(224, 77, 66, 0.2)';
            ctx.fill();
            ctx.strokeStyle = '#e04d42';
            ctx.lineWidth = 2;
            ctx.stroke();
        } else if (tool === 'knights') {
            ctx.beginPath();
            ctx.arc(x, y, 16, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(91, 142, 242, 0.18)';
            ctx.fill();
            ctx.strokeStyle = '#5b8ef2';
            ctx.lineWidth = 1.8;
            ctx.stroke();
        } else if (GARRISON_SPECS[tool] && hoveredBuilding && !hoveredBuilding.garrison) {
            const spec = GARRISON_SPECS[tool];
            const role = BUILDING_ROLES[hoveredBuilding.role] || BUILDING_ROLES.standard;
            const preferredMatch = !role.preferred || role.preferred.includes(tool);
            let range = spec.range * (preferredMatch ? role.rangeMult : 1.0);
            if (tool === 'archer') range += mods.archerRange;
            if (tool === 'frost_mage') range += mods.frostAreaBonus * 0.5;

            ctx.beginPath();
            ctx.arc(hoveredBuilding.cx, hoveredBuilding.cy, range, 0, Math.PI * 2);
            ctx.fillStyle = `${spec.color}16`;
            ctx.fill();
            ctx.strokeStyle = spec.color;
            ctx.lineWidth = 1.6;
            ctx.setLineDash([5, 5]);
            ctx.stroke();
            ctx.setLineDash([]);

            // Highlight building footprint
            ctx.beginPath();
            ctx.moveTo(hoveredBuilding.poly[0][0], hoveredBuilding.poly[0][1]);
            for (let i = 1; i < hoveredBuilding.poly.length; i++) ctx.lineTo(hoveredBuilding.poly[i][0], hoveredBuilding.poly[i][1]);
            ctx.closePath();
            ctx.strokeStyle = '#eec56f';
            ctx.lineWidth = 2.4;
            ctx.stroke();
        } else if (tool && tool.startsWith('spell_')) {
            const key = tool.replace('spell_', '');
            const spec = SPELL_SPECS[key];
            if (spec) {
                let rad = spec.radius;
                if (key === 'frost') rad += mods.frostAreaBonus;
                if (key === 'holy') rad += mods.holyBonusRadius;
                const col = key === 'frost' ? '#6cb8f0' : key === 'meteor' ? '#e04d42' : key === 'holy' ? '#eec56f' : '#e87e38';
                ctx.beginPath();
                ctx.arc(x, y, rad, 0, Math.PI * 2);
                ctx.fillStyle = `${col}22`;
                ctx.fill();
                ctx.strokeStyle = col;
                ctx.lineWidth = 2;
                ctx.setLineDash([7, 5]);
                ctx.stroke();
                ctx.setLineDash([]);
            }
        }
    }

    _drawFloatingTexts(ctx, engine) {
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        for (const ft of engine.floatingTexts) {
            ctx.globalAlpha = Math.min(1, ft.life);
            ctx.fillStyle = ft.color;
            ctx.fillText(ft.text, ft.x, ft.y);
        }
        ctx.globalAlpha = 1;
    }

    renderMinimap(engine, camera, mapOffscreen) {
        const ctx = this.miniCtx;
        if (!ctx) return;
        const mw = this.miniCanvas.width;
        const mh = this.miniCanvas.height;
        const sx = mw / WORLD_W;
        const sy = mh / WORLD_H;

        ctx.fillStyle = '#0d1014';
        ctx.fillRect(0, 0, mw, mh);

        if (mapOffscreen) {
            ctx.drawImage(mapOffscreen, 0, 0, mw, mh);
        }

        // Sanctuaries on minimap
        for (const s of engine.sanctuaries) {
            if (s.poly && s.poly.length >= 3) {
                ctx.beginPath();
                ctx.moveTo(s.poly[0][0] * sx, s.poly[0][1] * sy);
                for (let i = 1; i < s.poly.length; i++) {
                    ctx.lineTo(s.poly[i][0] * sx, s.poly[i][1] * sy);
                }
                ctx.closePath();
                ctx.fillStyle = 'rgba(82, 196, 138, 0.35)';
                ctx.fill();
                ctx.strokeStyle = 'rgba(103, 199, 226, 0.9)';
                ctx.lineWidth = 1.2;
                ctx.stroke();
            } else {
                ctx.fillStyle = 'rgba(82, 196, 138, 0.8)';
                ctx.beginPath();
                ctx.arc(s.x * sx, s.y * sy, 3.5, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Sample agents on minimap (fast stride)
        const stride = engine.agentHighWater > 2500 ? 3 : 1;
        for (let i = 0; i < engine.agentHighWater; i += stride) {
            if (!engine.active[i]) continue;
            const k = engine.kind[i];
            if (k === AGENT_CIVILIAN) ctx.fillStyle = 'rgba(103, 199, 226, 0.65)';
            else if (k === AGENT_KNIGHT) ctx.fillStyle = '#5b8ef2';
            else ctx.fillStyle = '#ff4b3e';
            ctx.fillRect(engine.x[i] * sx, engine.y[i] * sy, 1.8, 1.8);
        }

        // Camera viewport rectangle
        const halfW = (camera.viewW * 0.5) / camera.zoom;
        const halfH = (camera.viewH * 0.5) / camera.zoom;
        const vx = (camera.x - halfW) * sx;
        const vy = (camera.y - halfH) * sy;
        const vw = (halfW * 2) * sx;
        const vh = (halfH * 2) * sy;
        ctx.strokeStyle = '#eec56f';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(vx, vy, vw, vh);
    }
}
