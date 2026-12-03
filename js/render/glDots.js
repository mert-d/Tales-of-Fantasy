// js/render/glDots.js — WebGL2 Instanced Anti-Aliased Circle Renderer (10,000+ Agents @ 60 FPS) with Canvas2D Fallback

import {
    MAX_AGENTS,
    AGENT_CIVILIAN, AGENT_SHAMBLER, AGENT_RUNNER, AGENT_BRUTE, AGENT_NECROMANCER, AGENT_KNIGHT, AGENT_BLOATER,
    AGENT_MUTANT_JUGGERNAUT, AGENT_MUTANT_STALKER, AGENT_MUTANT_BROOD,
    CIV_PANIC, CIV_SHELTERED
} from '../config.js';

const VS_SRC = `#version 300 es
layout(location = 0) in vec2 a_quad;     // [-1, 1] quad
layout(location = 1) in vec2 a_pos;      // World x, y
layout(location = 2) in float a_rad;     // World radius
layout(location = 3) in vec4 a_color;    // RGBA

uniform vec2 u_camPos;
uniform vec2 u_viewSize;
uniform float u_zoom;

out vec2 v_uv;
out vec4 v_color;

void main() {
    vec2 worldPos = a_pos + a_quad * (a_rad * 1.35);
    vec2 screenPos = (worldPos - u_camPos) * u_zoom;
    vec2 clipPos = vec2(
        screenPos.x / (u_viewSize.x * 0.5),
       -screenPos.y / (u_viewSize.y * 0.5)
    );
    gl_Position = vec4(clipPos, 0.0, 1.0);
    v_uv = a_quad * 1.35;
    v_color = a_color;
}
`;

const FS_SRC = `#version 300 es
precision mediump float;
in vec2 v_uv;
in vec4 v_color;
out vec4 outColor;

void main() {
    float d = length(v_uv);
    if (d > 1.25) discard;

    // Subtle dark tactical rim around each dot so crowds stay readable
    float outerAlpha = 1.0 - smoothstep(1.02, 1.24, d);
    float innerMask = 1.0 - smoothstep(0.76, 0.96, d);
    vec3 rimCol = vec3(0.05, 0.06, 0.08);
    vec3 col = mix(rimCol, v_color.rgb, innerMask);

    // Slight bright core
    float core = 1.0 - smoothstep(0.0, 0.55, d);
    col += vec3(0.14) * core;

    outColor = vec4(col, outerAlpha * v_color.a);
}
`;

export class DotsRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: false });
        this.useWebGL = !!this.gl;

        // Interleaved instance buffer: [x, y, radius, r, g, b, a] = 7 floats per dot
        this.maxDots = MAX_AGENTS + 2000;
        this.instanceData = new Float32Array(this.maxDots * 7);

        if (this.useWebGL) {
            this._initGL();
        } else {
            this.ctx2d = canvas.getContext('2d');
        }
    }

    _initGL() {
        const gl = this.gl;
        const vs = this._compile(gl.VERTEX_SHADER, VS_SRC);
        const fs = this._compile(gl.FRAGMENT_SHADER, FS_SRC);
        if (!vs || !fs) {
            this.useWebGL = false;
            this.ctx2d = this.canvas.getContext('2d');
            return;
        }
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            console.error('Dots shader link error:', gl.getProgramInfoLog(prog));
            this.useWebGL = false;
            return;
        }
        this.prog = prog;
        this.uCamPos = gl.getUniformLocation(prog, 'u_camPos');
        this.uViewSize = gl.getUniformLocation(prog, 'u_viewSize');
        this.uZoom = gl.getUniformLocation(prog, 'u_zoom');

        this.vao = gl.createVertexArray();
        gl.bindVertexArray(this.vao);

        // Base quad
        const quad = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
        const quadBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
        gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

        // Dynamic instance buffer
        this.instBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
        gl.bufferData(gl.ARRAY_BUFFER, this.instanceData.byteLength, gl.DYNAMIC_DRAW);

        const stride = 7 * 4;
        // a_pos (2)
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 0);
        gl.vertexAttribDivisor(1, 1);
        // a_rad (1)
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 8);
        gl.vertexAttribDivisor(2, 1);
        // a_color (4)
        gl.enableVertexAttribArray(3);
        gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 12);
        gl.vertexAttribDivisor(3, 1);

        gl.bindVertexArray(null);
    }

    _compile(type, src) {
        const gl = this.gl;
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
            console.error('Shader compile error:', gl.getShaderInfoLog(s));
            gl.deleteShader(s);
            return null;
        }
        return s;
    }

    resize(w, h, dpr) {
        this.canvas.width = Math.floor(w * dpr);
        this.canvas.height = Math.floor(h * dpr);
        this.dpr = dpr;
        if (this.useWebGL) {
            this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        } else if (this.ctx2d) {
            this.ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
    }

    render(engine, camera, shakeX = 0, shakeY = 0) {
        // Pack visible agents & projectiles into flat Float32Array
        const data = this.instanceData;
        let count = 0;

        const halfW = (camera.viewW * 0.5) / camera.zoom + 30;
        const halfH = (camera.viewH * 0.5) / camera.zoom + 30;
        const minX = camera.x - halfW, maxX = camera.x + halfW;
        const minY = camera.y - halfH, maxY = camera.y + halfH;

        const active = engine.active;
        const kind = engine.kind;
        const sub = engine.substate;
        const ax = engine.x;
        const ay = engine.y;
        const rad = engine.radius;
        const freeze = engine.freezeTimer;
        const slow = engine.slowTimer;
        const flash = engine.flashTimer;
        const hi = engine.agentHighWater;

        for (let i = 0; i < hi; i++) {
            if (!active[i]) continue;
            const px = ax[i], py = ay[i];
            if (px < minX || px > maxX || py < minY || py > maxY) continue;

            let r, g, b, a = 1.0;
            const k = kind[i];

            if (k === AGENT_CIVILIAN) {
                if (sub[i] === CIV_SHELTERED) { r = 0.34; g = 0.85; b = 0.58; }
                else if (sub[i] === CIV_PANIC) { r = 0.72; g = 0.94; b = 1.00; }
                else { r = 0.44; g = 0.78; b = 0.89; }
            } else if (k === AGENT_KNIGHT) {
                r = 0.36; g = 0.62; b = 0.98;
            } else if (freeze[i] > 0) {
                r = 0.60; g = 0.88; b = 1.00;
            } else if (k === AGENT_RUNNER) {
                r = 0.99; g = 0.50; b = 0.20;
            } else if (k === AGENT_BLOATER) {
                r = 0.62; g = 0.92; b = 0.28;
            } else if (k === AGENT_BRUTE) {
                r = 0.76; g = 0.14; b = 0.22;
            } else if (k === AGENT_NECROMANCER) {
                r = 0.84; g = 0.38; b = 0.92;
            } else if (k === AGENT_MUTANT_JUGGERNAUT) {
                r = 0.94; g = 0.16; b = 0.18;
            } else if (k === AGENT_MUTANT_STALKER) {
                r = 1.00; g = 0.60; b = 0.14;
            } else if (k === AGENT_MUTANT_BROOD) {
                r = 0.68; g = 0.96; b = 0.26;
            } else {
                // Shambler zombie
                r = 0.89; g = 0.28; b = 0.24;
            }

            if (slow[i] > 0 && freeze[i] <= 0 && k !== AGENT_CIVILIAN && k !== AGENT_KNIGHT) {
                r = r * 0.55 + 0.30;
                g = g * 0.55 + 0.42;
                b = b * 0.55 + 0.45;
            }

            if (flash[i] > 0) {
                r = Math.min(1, r + 0.55);
                g = Math.min(1, g + 0.55);
                b = Math.min(1, b + 0.55);
            }

            const off = count * 7;
            data[off]     = px;
            data[off + 1] = py;
            data[off + 2] = rad[i];
            data[off + 3] = r;
            data[off + 4] = g;
            data[off + 5] = b;
            data[off + 6] = a;
            count++;
        }

        // Pack Projectiles as bright glowing dots
        for (let i = 0; i < engine.projectiles.length && count < this.maxDots; i++) {
            const p = engine.projectiles[i];
            const off = count * 7;
            data[off]     = p.x;
            data[off + 1] = p.y;
            data[off + 2] = p.type === 'trebuchet' ? 5.2 : (p.type === 'archer' ? 2.1 : 3.4);
            if (p.type === 'fire_mage') { data[off + 3] = 1.0; data[off + 4] = 0.58; data[off + 5] = 0.20; }
            else if (p.type === 'frost_mage') { data[off + 3] = 0.52; data[off + 4] = 0.86; data[off + 5] = 1.0; }
            else if (p.type === 'trebuchet') { data[off + 3] = 0.96; data[off + 4] = 0.82; data[off + 5] = 0.44; }
            else { data[off + 3] = 0.55; data[off + 4] = 0.96; data[off + 5] = 0.68; }
            data[off + 6] = 1.0;
            count++;
        }

        if (this.useWebGL) {
            const gl = this.gl;
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            if (count === 0) return;

            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

            gl.useProgram(this.prog);
            gl.uniform2f(this.uCamPos, camera.x - shakeX / camera.zoom, camera.y - shakeY / camera.zoom);
            gl.uniform2f(this.uViewSize, camera.viewW, camera.viewH);
            gl.uniform1f(this.uZoom, camera.zoom);

            gl.bindVertexArray(this.vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, count * 7));
            gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
            gl.bindVertexArray(null);
        } else if (this.ctx2d) {
            const ctx = this.ctx2d;
            ctx.clearRect(0, 0, camera.viewW, camera.viewH);
            ctx.save();
            ctx.translate(camera.viewW * 0.5 + shakeX, camera.viewH * 0.5 + shakeY);
            ctx.scale(camera.zoom, camera.zoom);
            ctx.translate(-camera.x, -camera.y);
            for (let i = 0; i < count; i++) {
                const off = i * 7;
                ctx.fillStyle = `rgb(${(data[off + 3] * 255) | 0},${(data[off + 4] * 255) | 0},${(data[off + 5] * 255) | 0})`;
                ctx.beginPath();
                ctx.arc(data[off], data[off + 1], data[off + 2], 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }
    }
}
