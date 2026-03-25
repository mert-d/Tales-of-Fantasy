// frontend/engine/overlay.js
import { offsetToPixel } from './hex-geometry.js';

// Constants matching backend src/core/constants.rs
const BLD_FORTRESS = 1 << 1;
const FLAG_COMBAT  = 1 << 2;

export class OverlayRenderer {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');
        
        // Load assets
        this.assets = {
            castle: new Image(),
            village: new Image(),
            combat: new Image()
        };
        
        this.assets.castle.src = 'assets/castle.png';
        this.assets.village.src = 'assets/village.png';
        this.assets.combat.src = 'assets/combat.png';

        this.resize();
        window.addEventListener('resize', () => this.resize());
        
        // Animation state
        this.time = 0;
        this.floatingTexts = [];
        this.armies = [];
        this.heroes = [];
        this.nationCapitals = {};
    }

    updateCapitals(state) {
        if (!state.diplomacy || !state.diplomacy.nations || !state.buffers.owner || !state.buffers.buildings) return;
        this.nationCapitals = {};
        
        for (const nation of state.diplomacy.nations) {
            for (let i = 0; i < state.mapHeight * state.mapWidth; i++) {
                if (state.buffers.owner[i] === nation.id && (state.buffers.buildings[i] & BLD_FORTRESS)) {
                    this.nationCapitals[nation.id] = {
                        name: nation.name,
                        col: i % state.mapWidth,
                        row: Math.floor(i / state.mapWidth)
                    };
                    break;
                }
            }
        }
    }

    updateArmies(armies) {
        this.armies = armies;
    }

    updateHeroes(heroes) {
        this.heroes = heroes;
    }

    addFloatingText(x, y, text, color) {
        this.floatingTexts.push({
            x: x,
            y: y,
            text: text,
            color: color,
            life: 1.0 // 1 second lifespan
        });
    }

    resize() {
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
    }

    render(dt, state, camera) {
        this.time += dt;
        const ctx = this.ctx;
        
        // Clear previous frame
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        
        if (!state.buffers.owner || !state.buffers.population) return;
        
        // Setup camera transform
        ctx.save();
        ctx.translate(this.canvas.width / 2, this.canvas.height / 2);
        ctx.scale(camera.zoom, camera.zoom);
        ctx.translate(-camera.x, -camera.y);

        // Calculate visible hex bounds based on camera
        // Hex logic: row spacing = 1.5, col spacing = sqrt(3) ~ 1.732
        const viewWidthRadius = (this.canvas.width / 2) / camera.zoom;
        const viewHeightRadius = (this.canvas.height / 2) / camera.zoom;
        
        // Roughly find min/max cols and rows
        const minRow = Math.max(0, Math.floor((camera.y - viewHeightRadius) / 1.5) - 2);
        const maxRow = Math.min(state.mapHeight - 1, Math.ceil((camera.y + viewHeightRadius) / 1.5) + 2);
        
        const minCol = Math.max(0, Math.floor((camera.x - viewWidthRadius) / 1.732) - 2);
        const maxCol = Math.min(state.mapWidth - 1, Math.ceil((camera.x + viewWidthRadius) / 1.732) + 2);

        // Assets scale bounds
        // The hex size is 1.0. Asset size should fit nicely.
        const iconSize = 2.0;

        for (let row = minRow; row <= maxRow; row++) {
            for (let col = minCol; col <= maxCol; col++) {
                const i = row * state.mapWidth + col;
                
                // Read buffers
                const pop = state.buffers.population[i];
                const bld = state.buffers.buildings ? state.buffers.buildings[i] : 0;
                const flags = state.buffers.flags ? state.buffers.flags[i] : 0;
                
                // Check if there's anything to draw
                const hasCastle = (bld & BLD_FORTRESS) !== 0;
                const isVillage = pop > 50.0;
                const isCombat = (flags & FLAG_COMBAT) !== 0;
                
                if (!hasCastle && !isVillage && !isCombat) continue;
                
                // Get pixel position
                const pos = offsetToPixel(col, row);
                
                // Render base icon (Castle > Village)
                if (hasCastle) {
                    ctx.drawImage(
                        this.assets.castle, 
                        pos.x - iconSize, pos.y - iconSize, 
                        iconSize * 2, iconSize * 2
                    );
                } else if (isVillage) {
                    // Slight pulsing scale for villages growing
                    let vSize = iconSize * 0.7; // Smaller than castle
                    if (pop > 800) vSize *= 1.2;
                    ctx.drawImage(
                        this.assets.village, 
                        pos.x - vSize, pos.y - vSize, 
                        vSize * 2, vSize * 2
                    );
                }
                
                // Render combat effects over it
                if (isCombat) {
                    // Pulse alpha
                    const alpha = 0.5 + Math.sin(this.time * 8.0) * 0.5;
                    ctx.globalAlpha = alpha;
                    
                    // Rotate
                    ctx.save();
                    ctx.translate(pos.x, pos.y);
                    ctx.rotate(this.time * 2.0);
                    ctx.drawImage(
                        this.assets.combat, 
                        -iconSize, -iconSize, 
                        iconSize * 2, iconSize * 2
                    );
                    ctx.restore();
                    
                    ctx.globalAlpha = 1.0;
                }
            }
        }
        
        // Render Armies Phase
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        if (this.armies && this.armies.length > 0) {
            for (const army of this.armies) {
                const col = army.cellId % state.mapWidth;
                const row = Math.floor(army.cellId / state.mapWidth);
                const pos = offsetToPixel(col, row);
                
                // Draw token
                const icon = army.size >= 100 ? "🛡️" : "⚔️";
                const fontSize = army.size >= 100 ? 10 : 8; // Adjust size for token
                ctx.font = `${fontSize}px Arial`;
                ctx.globalAlpha = army.morale < 0.5 ? 0.6 : 1.0; // Dim if low morale
                
                // Float slightly based on time to look active
                const floatY = Math.sin(this.time * 4.0 + army.cellId) * 0.2;
                
                // Draw drop shadow manually for readability
                ctx.fillStyle = 'rgba(0,0,0,0.8)';
                ctx.fillText(icon, pos.x, pos.y + floatY);
                ctx.fillText(icon, pos.x, pos.y + floatY);
                
                // We draw emoji - doesn't need fillStyle, browser handles it
                ctx.fillText(icon, pos.x, pos.y + floatY);
                
                // Draw army size
                ctx.font = 'bold 3.5px Inter, sans-serif';
                ctx.fillStyle = '#ffffff';
                ctx.fillText(Math.floor(army.size), pos.x, pos.y + floatY + 5);
                
                ctx.globalAlpha = 1.0;
            }
        }
        
        // Render Heroes Phase
        if (this.heroes && this.heroes.length > 0) {
            const heroIcons = ['⚔️', '🧭', '👑'];
            for (const hero of this.heroes) {
                const col = hero.cellId % state.mapWidth;
                const row = Math.floor(hero.cellId / state.mapWidth);
                const pos = offsetToPixel(col, row);
                
                // Frustum cull
                if (col < minCol || col > maxCol || row < minRow || row > maxRow) continue;
                
                const icon = heroIcons[hero.role] || '🦸';
                ctx.font = '8px Arial';
                ctx.globalAlpha = 0.95;
                
                // Slight bounce
                const bounceY = Math.sin(this.time * 3.0 + hero.cellId * 0.7) * 0.3;
                
                // Gold glow halo behind hero
                ctx.fillStyle = 'rgba(255, 215, 0, 0.3)';
                ctx.beginPath();
                ctx.arc(pos.x, pos.y - 3 + bounceY, 2.5, 0, Math.PI * 2);
                ctx.fill();
                
                ctx.fillText(icon, pos.x, pos.y - 3 + bounceY);
                ctx.globalAlpha = 1.0;
            }
        }
        
        // Render Nation Banners Phase
        if (camera.zoom > 0.3 && this.nationCapitals) {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const fontSize = Math.max(3, Math.min(8, 5)); // Base world-space size
            ctx.font = `bold ${fontSize}px Inter, sans-serif`;
            
            for (const natId in this.nationCapitals) {
                const cap = this.nationCapitals[natId];
                
                // Frustum cull
                if (cap.col >= minCol && cap.col <= maxCol && cap.row >= minRow && cap.row <= maxRow) {
                    const pos = offsetToPixel(cap.col, cap.row);
                    
                    const textWidth = ctx.measureText(cap.name).width;
                    
                    // Render background pill
                    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
                    ctx.beginPath();
                    ctx.roundRect(pos.x - textWidth/2 - 2, pos.y - 10, textWidth + 4, 7, 2);
                    ctx.fill();
                    
                    // Render Nation Name
                    ctx.fillStyle = '#ffffff';
                    ctx.fillText(cap.name, pos.x, pos.y - 6.5);
                    
                    // Render Crown/Crest
                    ctx.font = `5px sans-serif`;
                    ctx.fillText("👑", pos.x, pos.y - 13);
                    ctx.font = `bold ${fontSize}px Inter, sans-serif`; // Restore
                }
            }
        }
        
        // Render Floating Texts
        // We render these WITHOUT scaling so text stays crisp and readable regardless of zoom
        ctx.restore(); // Undo the camera scale/translation transform!
        
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = 'bold 16px Inter, sans-serif';
        
        for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
            const ft = this.floatingTexts[i];
            
            // Convert map coordinates to screen coordinates for crisp text rendering
            const relX = (ft.x - camera.x) * camera.zoom;
            const relY = (ft.y - camera.y) * camera.zoom;
            const screenX = relX + (this.canvas.width / 2);
            // Floating upwards!
            const floatOffset = (1.0 - ft.life) * 40.0;
            const screenY = relY + (this.canvas.height / 2) - floatOffset;
            
            ctx.fillStyle = ft.color;
            ctx.globalAlpha = ft.life;
            ctx.fillText(ft.text, screenX, screenY);
            
            ft.life -= dt;
            if (ft.life <= 0) {
                this.floatingTexts.splice(i, 1);
            }
        }
        ctx.restore();
    }
}
