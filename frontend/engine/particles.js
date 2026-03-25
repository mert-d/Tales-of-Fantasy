import { ParticleVertexShader, ParticleFragmentShader } from './shaders.js';

export class ParticleSystem {
    constructor(gl) {
        this.gl = gl;
        this.maxParticles = 8192;
        this.aliveCount = 0;
        
        // Host physics/state arrays
        this.positions = new Float32Array(this.maxParticles * 2);
        this.velocities = new Float32Array(this.maxParticles * 2);
        this.lifetimes = new Float32Array(this.maxParticles);
        this.maxLifetimes = new Float32Array(this.maxParticles);
        
        // Host rendering arrays (sent to GPU)
        this.gpuPositions = new Float32Array(this.maxParticles * 2);
        this.gpuLifes = new Float32Array(this.maxParticles); // Normalized 0..1
        this.gpuSizes = new Float32Array(this.maxParticles);
        this.gpuColors = new Float32Array(this.maxParticles * 4);
        this.gpuTypes = new Float32Array(this.maxParticles);
        
        this.initShaders();
        this.initBuffers();
    }
    
    initShaders() {
        const gl = this.gl;
        
        const vs = this.compileShader(gl.VERTEX_SHADER, ParticleVertexShader);
        const fs = this.compileShader(gl.FRAGMENT_SHADER, ParticleFragmentShader);
        
        this.program = gl.createProgram();
        gl.attachShader(this.program, vs);
        gl.attachShader(this.program, fs);
        gl.linkProgram(this.program);
        
        if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) {
            console.error("Particle Program Error:", gl.getProgramInfoLog(this.program));
        }
        
        this.uProjectionLoc = gl.getUniformLocation(this.program, "u_projection");
    }
    
    compileShader(type, source) {
        const gl = this.gl;
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            console.error("Particle Shader Compile Error:", gl.getShaderInfoLog(shader));
            gl.deleteShader(shader);
            return null;
        }
        return shader;
    }
    
    initBuffers() {
        const gl = this.gl;
        
        // 1. Quad Geometry (2 triangles = 6 vertices)
        // A simple quad centered at 0,0 going from -0.5 to 0.5
        const quadVertices = new Float32Array([
            -0.5, -0.5,
             0.5, -0.5,
            -0.5,  0.5,
            -0.5,  0.5,
             0.5, -0.5,
             0.5,  0.5
        ]);
        
        this.quadVBO = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
        gl.bufferData(gl.ARRAY_BUFFER, quadVertices, gl.STATIC_DRAW);
        
        // 2. VAO
        this.vao = gl.createVertexArray();
        gl.bindVertexArray(this.vao);
        
        // Loc 0: a_quadVertex
        gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        
        // Instance Buffers
        // Loc 1: a_particlePos
        this.posBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.maxParticles * 2 * 4, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(1, 1);
        
        // Loc 2: a_particleLife
        this.lifeBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.lifeBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.maxParticles * 4, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(2, 1);
        
        // Loc 3: a_particleSize
        this.sizeBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.sizeBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.maxParticles * 4, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(3);
        gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(3, 1);
        
        // Loc 4: a_particleColor
        this.colorBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.colorBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.maxParticles * 4 * 4, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(4);
        gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(4, 1);
        
        // Loc 5: a_particleType
        this.typeBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.typeBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.maxParticles * 4, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(5);
        gl.vertexAttribPointer(5, 1, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(5, 1);
        
        gl.bindVertexArray(null);
    }
    
    spawn(x, y, vx, vy, life, size, r, g, b, a, type) {
        if (this.aliveCount >= this.maxParticles) return; // Pool full
        
        const i = this.aliveCount;
        
        this.positions[i * 2 + 0] = x;
        this.positions[i * 2 + 1] = y;
        
        this.velocities[i * 2 + 0] = vx;
        this.velocities[i * 2 + 1] = vy;
        
        this.lifetimes[i] = life;
        this.maxLifetimes[i] = life;
        
        this.gpuSizes[i] = size;
        
        this.gpuColors[i * 4 + 0] = r;
        this.gpuColors[i * 4 + 1] = g;
        this.gpuColors[i * 4 + 2] = b;
        this.gpuColors[i * 4 + 3] = a;
        
        this.gpuTypes[i] = type;
        
        this.aliveCount++;
    }
    
    // API for effects
    spawnFire(x, y) {
        // Upward drift, short life, red/orange
        const vx = (Math.random() - 0.5) * 10;
        const vy = -15 - Math.random() * 10;
        const life = 0.4 + Math.random() * 0.4;
        const size = 6 + Math.random() * 8;
        // 0-3 are fire types in our hypothetical atlas
        const type = Math.floor(Math.random() * 4); 
        this.spawn(x, y + ((Math.random()-0.5)*10), vx, vy, life, size, 1.0, 0.4, 0.1, 0.8, type);
    }
    
    spawnMagic(x, y) {
        // Random drift, medium life, purple/cyan
        const vx = (Math.random() - 0.5) * 8;
        const vy = (Math.random() - 0.5) * 8;
        const life = 1.0 + Math.random() * 1.0;
        const size = 4 + Math.random() * 4;
        const type = 4 + Math.floor(Math.random() * 4); // 4-7 magic
        
        // Randomly purple or cyan
        if (Math.random() > 0.5) {
            this.spawn(x + (Math.random()-0.5)*15, y + (Math.random()-0.5)*15, vx, vy, life, size, 0.8, 0.3, 1.0, 0.9, type);
        } else {
            this.spawn(x + (Math.random()-0.5)*15, y + (Math.random()-0.5)*15, vx, vy, life, size, 0.2, 0.8, 1.0, 0.9, type);
        }
    }
    
    spawnSnow(x, y) {
        // Downward drift, long life, white/grey
        const vx = (Math.random() - 0.5) * 5;
        const vy = 10 + Math.random() * 10;
        const life = 2.0 + Math.random() * 2.0;
        const size = 3 + Math.random() * 3;
        const type = 8 + Math.floor(Math.random() * 4); // 8-11 snow
        this.spawn(x + (Math.random()-0.5)*20, y, vx, vy, life, size, 0.9, 0.9, 1.0, 0.7, type);
    }
    
    update(dt) {
        if (this.aliveCount === 0 || dt <= 0) return;
        
        let alive = this.aliveCount;
        
        for (let i = 0; i < alive; ) {
            this.lifetimes[i] -= dt;
            
            if (this.lifetimes[i] <= 0) {
                // Swap with last alive particle to remove O(1)
                alive--;
                if (i !== alive) {
                    this.positions[i * 2 + 0] = this.positions[alive * 2 + 0];
                    this.positions[i * 2 + 1] = this.positions[alive * 2 + 1];
                    this.velocities[i * 2 + 0] = this.velocities[alive * 2 + 0];
                    this.velocities[i * 2 + 1] = this.velocities[alive * 2 + 1];
                    this.lifetimes[i] = this.lifetimes[alive];
                    this.maxLifetimes[i] = this.maxLifetimes[alive];
                    this.gpuSizes[i] = this.gpuSizes[alive];
                    
                    this.gpuColors[i*4+0] = this.gpuColors[alive*4+0];
                    this.gpuColors[i*4+1] = this.gpuColors[alive*4+1];
                    this.gpuColors[i*4+2] = this.gpuColors[alive*4+2];
                    this.gpuColors[i*4+3] = this.gpuColors[alive*4+3];
                    
                    this.gpuTypes[i] = this.gpuTypes[alive];
                }
            } else {
                // Update physics
                this.positions[i * 2 + 0] += this.velocities[i * 2 + 0] * dt;
                this.positions[i * 2 + 1] += this.velocities[i * 2 + 1] * dt;
                
                // Pack for GPU
                this.gpuPositions[i * 2 + 0] = this.positions[i * 2 + 0];
                this.gpuPositions[i * 2 + 1] = this.positions[i * 2 + 1];
                this.gpuLifes[i] = this.lifetimes[i] / this.maxLifetimes[i];
                
                i++;
            }
        }
        
        this.aliveCount = alive;
    }
    
    render(projMatrix) {
        if (this.aliveCount === 0) return;
        
        const gl = this.gl;
        
        // Enable additive blending for particles
        gl.enable(gl.BLEND);
        // Using ONE instead of SRC_ALPHA for additive, but since we premultiply in shader we can use ONE, ONE_MINUS_SRC_ALPHA for correct premul alpha.
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        
        gl.useProgram(this.program);
        gl.uniformMatrix3fv(this.uProjectionLoc, false, projMatrix);
        
        gl.bindVertexArray(this.vao);
        
        // Upload dynamic data for alive particles
        gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.gpuPositions, 0, this.aliveCount * 2);
        
        gl.bindBuffer(gl.ARRAY_BUFFER, this.lifeBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.gpuLifes, 0, this.aliveCount);
        
        gl.bindBuffer(gl.ARRAY_BUFFER, this.sizeBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.gpuSizes, 0, this.aliveCount);
        
        gl.bindBuffer(gl.ARRAY_BUFFER, this.colorBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.gpuColors, 0, this.aliveCount * 4);
        
        gl.bindBuffer(gl.ARRAY_BUFFER, this.typeBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.gpuTypes, 0, this.aliveCount);
        
        // Draw instances
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.aliveCount);
        
        gl.bindVertexArray(null);
        gl.disable(gl.BLEND);
        gl.depthMask(true);
    }
}
