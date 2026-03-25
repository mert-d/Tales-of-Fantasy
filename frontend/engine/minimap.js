import { BiomeColors, NationColors } from './map-modes.js';
import { offsetToPixel, HEX_WIDTH, ROW_HEIGHT } from './hex-geometry.js';

export class Minimap {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.canvas = document.createElement('canvas');
        this.canvas.width = 200;
        this.canvas.height = 200;
        this.ctx = this.canvas.getContext('2d');
        this.container.appendChild(this.canvas);
        
        this.terrainImage = null; // ImageBitmap of base terrain
        
        this.mapWidth = 0;
        this.mapHeight = 0;
        
        // Interaction state
        this.isDragging = false;
        
        this.canvas.addEventListener('mousedown', (e) => {
            this.isDragging = true;
            this.handleInteraction(e);
            e.preventDefault();
        });
        
        window.addEventListener('mousemove', (e) => {
            if (this.isDragging) {
                this.handleInteraction(e);
            }
        });
        
        window.addEventListener('mouseup', () => {
            this.isDragging = false;
        });
        
        // This will come from main.js on render
        this.onNavigate = null; 
    }
    
    initTerrainLayer(biomeBuffer, width, height) {
        this.mapWidth = width;
        this.mapHeight = height;
        
        // Need offscreen canvas to render terrain once
        const offscreen = document.createElement('canvas');
        offscreen.width = width;
        offscreen.height = height;
        
        const ctx = offscreen.getContext('2d');
        const imgData = ctx.createImageData(width, height);
        
        for (let row = 0; row < height; row++) {
            for (let col = 0; col < width; col++) {
                const i = row * width + col;
                const biome = biomeBuffer[i];
                const color = BiomeColors[biome] || BiomeColors[0];
                
                const p = (row * width + col) * 4;
                imgData.data[p + 0] = color[0];
                imgData.data[p + 1] = color[1];
                imgData.data[p + 2] = color[2];
                imgData.data[p + 3] = 255;
            }
        }
        
        ctx.putImageData(imgData, 0, 0);
        
        // Create an image bitmap for fast rendering
        createImageBitmap(offscreen).then(bmp => {
            this.terrainImage = bmp;
        });
    }
    
    handleInteraction(e) {
        if (!this.onNavigate || this.mapWidth === 0) return;
        
        const rect = this.canvas.getBoundingClientRect();
        let x = e.clientX - rect.left;
        let y = e.clientY - rect.top;
        
        // Clamp
        x = Math.max(0, Math.min(x, this.canvas.width));
        y = Math.max(0, Math.min(y, this.canvas.height));
        
        // Convert minimap pixel to map col/row
        const col = (x / this.canvas.width) * this.mapWidth;
        const row = (y / this.canvas.height) * this.mapHeight;
        
        // Convert col/row to world position
        const pos = offsetToPixel(col, row);
        
        this.onNavigate(pos.x, pos.y);
    }
    
    render(buffers, camera) {
        if (!this.terrainImage) return; // Not ready yet
        
        const ctx = this.ctx;
        
        // 1. Draw base terrain
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.drawImage(this.terrainImage, 0, 0, this.canvas.width, this.canvas.height);
        
        // 2. Political overlay (if owners exist)
        if (buffers.owner) {
            ctx.fillStyle = 'rgba(0,0,0,0.5)'; // dim terrain slightly under nations
            ctx.fillRect(0,0,this.canvas.width, this.canvas.height);
            
            const overlayData = ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
            
            for (let row = 0; row < this.mapHeight; row++) {
                for (let col = 0; col < this.mapWidth; col++) {
                    const i = row * this.mapWidth + col;
                    const owner = buffers.owner[i];
                    
                    if (owner !== -1) {
                        const color = NationColors[owner + 1] || NationColors[0];
                        
                        // Map col/row to minimap pixels
                        const mx = Math.floor((col / this.mapWidth) * this.canvas.width);
                        const my = Math.floor((row / this.mapHeight) * this.canvas.height);
                        
                        const p = (my * this.canvas.width + mx) * 4;
                        // Alpha blend
                        overlayData.data[p + 0] = Math.min(255, overlayData.data[p + 0] * 0.4 + color[0] * 0.6);
                        overlayData.data[p + 1] = Math.min(255, overlayData.data[p + 1] * 0.4 + color[1] * 0.6);
                        overlayData.data[p + 2] = Math.min(255, overlayData.data[p + 2] * 0.4 + color[2] * 0.6);
                    }
                }
            }
            
            ctx.putImageData(overlayData, 0, 0);
        }
        
        // 3. Draw Camera Viewport
        const viewWorldW = (window.innerWidth / 2) / camera.zoom;
        const viewWorldH = (window.innerHeight / 2) / camera.zoom;
        
        const boundsLeftCol = (camera.x - viewWorldW) / HEX_WIDTH;
        const boundsRightCol = (camera.x + viewWorldW) / HEX_WIDTH;
        const boundsTopRow = (camera.y - viewWorldH) / ROW_HEIGHT;
        const boundsBottomRow = (camera.y + viewWorldH) / ROW_HEIGHT;
        
        const mLeft = (boundsLeftCol / this.mapWidth) * this.canvas.width;
        const mRight = (boundsRightCol / this.mapWidth) * this.canvas.width;
        const mTop = (boundsTopRow / this.mapHeight) * this.canvas.height;
        const mBottom = (boundsBottomRow / this.mapHeight) * this.canvas.height;
        
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.strokeRect(mLeft, mTop, mRight - mLeft, mBottom - mTop);
    }
}
