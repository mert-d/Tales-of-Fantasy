// engine/renderer.js
import { HexVertexShader, HexFragmentShader, BorderVertexShader, BorderFragmentShader, FlashFragmentShader } from './shaders.js';
import { createHexGeometry, offsetToPixel, Camera, createFullscreenQuad } from './hex-geometry.js';
import { EffectsManager } from './effects.js';
import { ParticleSystem } from './particles.js';

export class Renderer {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        this.gl = this.canvas.getContext('webgl2', {
            alpha: false,
            antialias: false, // We'll do MSAA or SDF post-process
            depth: false
        });

        if (!this.gl) {
            throw new Error("WebGL 2.0 is not supported on this device.");
        }

        // Camera
        this.camera = new Camera(window.innerWidth, window.innerHeight);
        this.resize();
        window.addEventListener('resize', () => this.resize());

        // State
        this.cellCount = 0;
        this.mapWidth = 0;
        
        // Instance Data Arrays (CPU Side)
        this.instanceOffsets = null;
        this.instanceColors = null;
        this.instanceTargetColors = null;
        this.instanceLerps = null;
        this.instanceOwnerIds = null;
        
        this.effects = new EffectsManager();
        this.particleSystem = new ParticleSystem(this.gl);
        
        this.initShaders();
        this.initGeometry();
    }

    resize() {
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        this.camera.resize(this.canvas.width, this.canvas.height);
        if (this.gl) this.setupFBO();
    }

    setupFBO() {
        const gl = this.gl;
        if (this.fbo) {
            gl.deleteFramebuffer(this.fbo);
            gl.deleteTexture(this.colorTex);
            gl.deleteTexture(this.ownerTex);
        }
        
        this.fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
        
        // 1. Color Texture
        this.colorTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.canvas.width, this.canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.colorTex, 0);
        
        // 2. Owner Texture (R8)
        this.ownerTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.ownerTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, this.canvas.width, this.canvas.height, 0, gl.RED, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); // Must be nearest!
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.ownerTex, 0);

        // Tell WebGL we are drawing to both attachments
        gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
        
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // Compile a shader
    compileShader(type, source) {
        const gl = this.gl;
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            console.error("Shader Compile Error:", gl.getShaderInfoLog(shader));
            gl.deleteShader(shader);
            return null;
        }
        return shader;
    }

    initShaders() {
        const gl = this.gl;
        
        const vs = this.compileShader(gl.VERTEX_SHADER, HexVertexShader);
        const fs = this.compileShader(gl.FRAGMENT_SHADER, HexFragmentShader);
        
        this.hexProgram = gl.createProgram();
        gl.attachShader(this.hexProgram, vs);
        gl.attachShader(this.hexProgram, fs);
        gl.linkProgram(this.hexProgram);
        
        if (!gl.getProgramParameter(this.hexProgram, gl.LINK_STATUS)) {
            console.error("Program Link Error:", gl.getProgramInfoLog(this.hexProgram));
        }
        
        // Uniforms
        this.uProjectionLoc = gl.getUniformLocation(this.hexProgram, "u_projection");
        this.uTimeLoc = gl.getUniformLocation(this.hexProgram, "u_time");
        
        // --- 2. Border Post-Process Shader ---
        const bVs = this.compileShader(gl.VERTEX_SHADER, BorderVertexShader);
        const bFs = this.compileShader(gl.FRAGMENT_SHADER, BorderFragmentShader);
        this.borderProgram = gl.createProgram();
        gl.attachShader(this.borderProgram, bVs);
        gl.attachShader(this.borderProgram, bFs);
        gl.linkProgram(this.borderProgram);
        
        this.uBorderColorTex = gl.getUniformLocation(this.borderProgram, 'u_colorTex');
        this.uBorderOwnerTex = gl.getUniformLocation(this.borderProgram, 'u_ownerTex');
        this.uBorderResolution = gl.getUniformLocation(this.borderProgram, 'u_resolution');
        this.uBorderTime = gl.getUniformLocation(this.borderProgram, 'u_time');
        
        // --- 3. Whiteout Flash Shader ---
        const fFs = this.compileShader(gl.FRAGMENT_SHADER, FlashFragmentShader);
        this.flashProgram = gl.createProgram();
        gl.attachShader(this.flashProgram, bVs); // Reuse fullscreen Vertex Shader
        gl.attachShader(this.flashProgram, fFs);
        gl.linkProgram(this.flashProgram);
        
        this.uFlashColor = gl.getUniformLocation(this.flashProgram, 'u_color');
    }

    initGeometry() {
        const gl = this.gl;
        
        // 1. Create Hex Vertex Buffer (Base Geometry)
        const hexVertices = createHexGeometry();
        this.hexVBO = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.hexVBO);
        gl.bufferData(gl.ARRAY_BUFFER, hexVertices, gl.STATIC_DRAW);
        
        // 2. Create VAO for Instanced Rendering
        this.hexVAO = gl.createVertexArray();
        gl.bindVertexArray(this.hexVAO);
        
        // Location 0: a_position (vec2)
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        
        // Unbind
        gl.bindVertexArray(null);
        
        this.initPostProcess();
    }
    
    initPostProcess() {
        const gl = this.gl;
        const quadVertices = createFullscreenQuad();
        this.quadVBO = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
        gl.bufferData(gl.ARRAY_BUFFER, quadVertices, gl.STATIC_DRAW);
        
        this.quadVAO = gl.createVertexArray();
        gl.bindVertexArray(this.quadVAO);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(null);
    }

    /**
     * Allocate instance buffers when Map is loaded
     */
    allocateMap(width, height, count) {
        this.mapWidth = width;
        this.cellCount = count;
        
        const gl = this.gl;
        
        // Allocate CPU Typed Arrays
        this.instanceOffsets = new Float32Array(count * 2);
        this.instanceColors = new Float32Array(count * 4);
        this.instanceTargetColors = new Float32Array(count * 4);
        this.instanceLerps = new Float32Array(count); // [0..1]
        this.instanceOwnerIds = new Float32Array(count);
        this.instanceBiomeIds = new Float32Array(count);
        this.instanceElevations = new Float32Array(count);
        
        // Staging arrays for compact frustum culling upload
        this.visibleOffsets = new Float32Array(count * 2);
        this.visibleColors = new Float32Array(count * 4);
        this.visibleTargetColors = new Float32Array(count * 4);
        this.visibleLerps = new Float32Array(count);
        this.visibleOwnerIds = new Float32Array(count);
        this.visibleBiomeIds = new Float32Array(count);
        this.visibleElevations = new Float32Array(count);
        this.visibleCount = 0;
        
        // Pre-calculate fixed hex positions
        for (let row = 0; row < height; row++) {
            for (let col = 0; col < width; col++) {
                const i = row * width + col;
                const { x, y } = offsetToPixel(col, row);
                this.instanceOffsets[i * 2 + 0] = x;
                this.instanceOffsets[i * 2 + 1] = y;
            }
        }
        
        gl.bindVertexArray(this.hexVAO);
        
        // Location 1: a_offset (vec2) -- DYNAMIC (computed for visible cells)
        this.offsetBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.offsetBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.instanceOffsets, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(1, 1); // Advance per instance
        
        // Location 2: a_color (vec4) -- DYNAMIC
        this.colorBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.colorBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.instanceColors, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(2, 1);
        
        // Location 3: a_targetColor (vec4) -- DYNAMIC
        this.targetColorBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.targetColorBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.instanceTargetColors, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(3);
        gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(3, 1);
        
        // Location 4: a_lerpT (float) -- DYNAMIC
        this.lerpBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.lerpBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.instanceLerps, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(4);
        gl.vertexAttribPointer(4, 1, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(4, 1);
        
        // Location 5: a_ownerId (float) -- DYNAMIC
        this.ownerIdBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.ownerIdBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.instanceOwnerIds, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(5);
        gl.vertexAttribPointer(5, 1, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(5, 1);
        
        // Location 6: a_biomeId (float) -- DYNAMIC
        this.biomeIdBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.biomeIdBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.instanceBiomeIds, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(6);
        gl.vertexAttribPointer(6, 1, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(6, 1);

        // Location 7: a_elevation (float) -- DYNAMIC
        this.elevationBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.elevationBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.instanceElevations, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(7);
        gl.vertexAttribPointer(7, 1, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(7, 1);
        
        gl.bindVertexArray(null);
        
        // Center camera on map
        this.camera.centerOn(width * 16, height * 16 * 0.75);
        this.camera.zoom = 1.0;
        this.camera.targetZoom = 1.0;
    }

    /**
     * Compute tile coordinates visible to camera with padding
     */
    computeVisibleCells() {
        if (!this.camera || this.mapWidth === 0) return { minRow: 0, maxRow: 0, minCol: 0, maxCol: 0 };
        
        const viewWidthRadius = (this.canvas.width / 2) / this.camera.zoom;
        const viewHeightRadius = (this.canvas.height / 2) / this.camera.zoom;
        
        // Rough hex size logic: row spacing = 24 (16 * 1.5), col spacing = 27.7 (~16 * 1.732)
        const rowSpacing = 24.0;
        const colSpacing = 27.7128;
        
        const minRow = Math.max(0, Math.floor((this.camera.y - viewHeightRadius) / rowSpacing) - 3);
        const maxRow = Math.min((this.cellCount / this.mapWidth) - 1, Math.ceil((this.camera.y + viewHeightRadius) / rowSpacing) + 3);
        
        const minCol = Math.max(0, Math.floor((this.camera.x - viewWidthRadius) / colSpacing) - 3);
        const maxCol = Math.min(this.mapWidth - 1, Math.ceil((this.camera.x + viewWidthRadius) / colSpacing) + 3);
        
        return { minRow, maxRow, minCol, maxCol };
    }

    /**
     * Pack and upload visible data arrays tightly to the start of GPU buffers.
     */
    uploadVisibleData(visibleCount) {
        this.visibleCount = visibleCount;
        if (visibleCount === 0) return;
        
        const gl = this.gl;
        
        gl.bindBuffer(gl.ARRAY_BUFFER, this.offsetBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.visibleOffsets, 0, visibleCount * 2);
        
        gl.bindBuffer(gl.ARRAY_BUFFER, this.colorBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.visibleColors, 0, visibleCount * 4);
        
        gl.bindBuffer(gl.ARRAY_BUFFER, this.targetColorBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.visibleTargetColors, 0, visibleCount * 4);
        
        gl.bindBuffer(gl.ARRAY_BUFFER, this.lerpBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.visibleLerps, 0, visibleCount);
        
        gl.bindBuffer(gl.ARRAY_BUFFER, this.ownerIdBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.visibleOwnerIds, 0, visibleCount);
        
        gl.bindBuffer(gl.ARRAY_BUFFER, this.biomeIdBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.visibleBiomeIds, 0, visibleCount);
        
        gl.bindBuffer(gl.ARRAY_BUFFER, this.elevationBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.visibleElevations, 0, visibleCount);
    }

    /**
     * Main Render Loop
     */
    render(dt) {
        const gl = this.gl;
        
        // Update camera & effects
        this.camera.update(dt);
        this.effects.update(dt);
        
        if (this.cellCount === 0 || !this.fbo) return;
        
        // --- Pass 1: Render Hexes to FBO ---
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
        gl.clearColor(0.06, 0.07, 0.08, 1.0); // --bg-dark
        // Clear both attachments
        gl.clear(gl.COLOR_BUFFER_BIT);
        
        // Use Program
        gl.useProgram(this.hexProgram);
        
        // Apply camera shake if any
        let projMatrix = this.camera.getProjectionMatrix();
        if (this.effects.shakeIntensity > 0) {
            projMatrix[6] += (this.effects.shakeOffset.x * 2.0 / this.canvas.width);
            projMatrix[7] += (this.effects.shakeOffset.y * -2.0 / this.canvas.height);
        }
        
        // Upload Camera Matrix
        gl.uniformMatrix3fv(this.uProjectionLoc, false, projMatrix);
        
        // Upload Time
        gl.uniform1f(this.uTimeLoc, performance.now() / 1000.0);
        
        // Bind VAO and draw all hexes in one instanced draw call (18 vertices per hex)
        gl.bindVertexArray(this.hexVAO);
        // 6 triangles = 18 vertices total
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 18, this.visibleCount);
        
        // --- Pass 1.5: Draw GPU Particles into FBO ---
        if (this.particleSystem) {
            this.particleSystem.update(dt);
            this.particleSystem.render(projMatrix);
        }
        
        // --- Pass 2: Post-Processing (Borders) ---
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.clearColor(0.06, 0.07, 0.08, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        
        gl.useProgram(this.borderProgram);
        
        // Bind textures
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
        gl.uniform1i(this.uBorderColorTex, 0);
        
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.ownerTex);
        gl.uniform1i(this.uBorderOwnerTex, 1);
        
        gl.uniform2f(this.uBorderResolution, this.canvas.width, this.canvas.height);
        gl.uniform1f(this.uBorderTime, performance.now() / 1000.0);
        
        gl.bindVertexArray(this.quadVAO);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        
        // --- Pass 3: Whiteout Flash Overlay ---
        if (this.effects.flashAlpha > 0) {
            gl.useProgram(this.flashProgram);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            
            gl.uniform4f(this.uFlashColor, 1.0, 1.0, 1.0, this.effects.flashAlpha);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
            
            gl.disable(gl.BLEND);
        }
        
        gl.bindVertexArray(null);
    }
}
