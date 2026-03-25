// engine/hex-geometry.js
// Handles pointy-top even-r hex grid math and camera projection

// Standard hex metrics
export const HEX_SIZE = 16.0; // Radius from center to corner
export const HEX_WIDTH = Math.sqrt(3) * HEX_SIZE;
export const HEX_HEIGHT = 2 * HEX_SIZE;
export const ROW_HEIGHT = 1.5 * HEX_SIZE; // 3/4 of height

/**
 * Creates a Float32Array containing vertices for a single unit pointing-top hex.
 * Contains 6 triangles (18 vertices, 36 floats for x,y).
 */
export function createHexGeometry() {
    // 6 triangles emanating from center (0,0)
    // Vertices at angles: 30, 90, 150, 210, 270, 330 degrees
    const vertices = new Float32Array(6 * 3 * 2); 
    
    let i = 0;
    for (let j = 0; j < 6; j++) {
        // Center vertex
        vertices[i++] = 0.0;
        vertices[i++] = 0.0;
        
        // Edge vertex 1
        const angle_deg_1 = 60 * j - 30;
        const angle_rad_1 = Math.PI / 180 * angle_deg_1;
        vertices[i++] = HEX_SIZE * Math.cos(angle_rad_1);
        vertices[i++] = HEX_SIZE * Math.sin(angle_rad_1);
        
        // Edge vertex 2
        const angle_deg_2 = 60 * (j + 1) - 30;
        const angle_rad_2 = Math.PI / 180 * angle_deg_2;
        vertices[i++] = HEX_SIZE * Math.cos(angle_rad_2);
        vertices[i++] = HEX_SIZE * Math.sin(angle_rad_2);
    }
    
    return vertices;
}

/**
 * Creates a standard fullscreen quad in clip space [-1, 1].
 * Used for post-processing passes (SDF Borders, Flashes, etc).
 */
export function createFullscreenQuad() {
    return new Float32Array([
        -1.0, -1.0,
         1.0, -1.0,
        -1.0,  1.0,
        -1.0,  1.0,
         1.0, -1.0,
         1.0,  1.0
    ]);
}

/**
 * Converts map offset coordinates (col, row) to centered pixel coordinates.
 * Matches Rust backend's even-r layout.
 */
export function offsetToPixel(col, row) {
    // even-r: even rows are shifted right by half a width
    const x = HEX_WIDTH * (col + 0.5 * (row & 1));
    const y = ROW_HEIGHT * row;
    return { x, y };
}

/**
 * Converts pixel coordinates to offset (col, row). Used for mouse picking.
 */
export function pixelToOffset(x, y) {
    const q = (Math.sqrt(3)/3 * x  -  1./3 * y) / HEX_SIZE;
    const r = (                        2./3 * y) / HEX_SIZE;
    
    // Round to nearest axial coordinates
    let rq = Math.round(q);
    let rr = Math.round(r);
    let rs = Math.round(-q - r);
    
    const qDiff = Math.abs(rq - q);
    const rDiff = Math.abs(rr - r);
    const sDiff = Math.abs(rs - (-q - r));
    
    if (qDiff > rDiff && qDiff > sDiff) {
        rq = -rr - rs;
    } else if (rDiff > sDiff) {
        rr = -rq - rs;
    }
    
    // axial back to offset even-r
    const col = rq + (rr >> 1);
    const row = rr;
    
    return { col, row };
}

// -------------------------------------------------------------
// Camera System
// -------------------------------------------------------------
export class Camera {
    constructor(viewWidth, viewHeight) {
        this.x = 0;
        this.y = 0;
        this.zoom = 1.0;
        
        this.viewWidth = viewWidth;
        this.viewHeight = viewHeight;
        
        this.minZoom = 0.1;
        this.maxZoom = 4.0;
        
        // Target values for smooth trailing
        this.targetX = 0;
        this.targetY = 0;
        this.targetZoom = 1.0;
    }
    
    resize(w, h) {
        this.viewWidth = w;
        this.viewHeight = h;
    }
    
    centerOn(px, py) {
        this.x = px;
        this.y = py;
        this.targetX = px;
        this.targetY = py;
    }
    
    update(dt) {
        // Smooth camera movement (lerp)
        const lerpFactor = 1.0 - Math.exp(-15.0 * dt);
        this.x += (this.targetX - this.x) * lerpFactor;
        this.y += (this.targetY - this.y) * lerpFactor;
        this.zoom += (this.targetZoom - this.zoom) * lerpFactor;
    }
    
    // Returns 3x3 projection matrix for WebGL shader
    getProjectionMatrix() {
        // 1. Translate point to camera center
        // 2. Scale by zoom
        // 3. Scale by inverse half-resolution to get from pixels to clip space [-1, 1]
        // 4. Flip Y axis because WebGL clip space Y is up, but our map Y is down
        
        const scaleX = (2.0 / this.viewWidth) * this.zoom;
        const scaleY = (-2.0 / this.viewHeight) * this.zoom;
        
        // 3x3 Matrix for 2D transforms: [sx, 0, 0,  0, sy, 0,  tx, ty, 1]
        return new Float32Array([
            scaleX, 0, 0,
            0, scaleY, 0,
            -this.x * scaleX, -this.y * scaleY, 1
        ]);
    }
    
    screenToPixel(screenX, screenY) {
        // Center relative
        const relX = screenX - this.viewWidth / 2;
        const relY = screenY - this.viewHeight / 2;
        
        // Apply inverse zoom and add camera position
        return {
            x: (relX / this.zoom) + this.x,
            y: (relY / this.zoom) + this.y
        };
    }
}
