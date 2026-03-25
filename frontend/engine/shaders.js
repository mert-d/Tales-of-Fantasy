// engine/shaders.js

export const HexVertexShader = `#version 300 es
layout(location = 0) in vec2 a_position;      // Hex geometry vertex
layout(location = 1) in vec2 a_offset;        // Per-instance hex world position (x, y)
layout(location = 2) in vec4 a_color;         // Per-instance base color
layout(location = 3) in vec4 a_targetColor;   // Per-instance lerp target color
layout(location = 4) in float a_lerpT;        // Per-instance lerp progress [0..1]
layout(location = 5) in float a_ownerId;      // Per-instance owner ID for borders
layout(location = 6) in float a_biomeId;      // Per-instance biome ID
layout(location = 7) in float a_elevation;    // Per-instance elevation

uniform mat3 u_projection; // Camera MVP
uniform float u_time;      // Time in seconds

out vec4 v_color;
flat out float v_ownerId;
out vec2 v_localPos;
flat out float v_biomeId;
out float v_elevation;

void main() {
    // 1. Interpolate color on GPU
    v_color = mix(a_color, a_targetColor, a_lerpT);
    v_ownerId = a_ownerId;
    v_biomeId = a_biomeId;
    v_elevation = a_elevation;
    
    // Local pos normalized roughly to [-1, 1] assuming HEX_SIZE=16.0
    v_localPos = a_position / 16.0;
    
    // 2. Apply instance offset to local geometry
    vec2 worldPos = a_position + a_offset;
    
    // 3. Apply Camera Projection (3x3 matrix * vec3)
    vec3 clipPos = u_projection * vec3(worldPos, 1.0);
    
    gl_Position = vec4(clipPos.xy, 0.0, 1.0);
}
`;

export const HexFragmentShader = `#version 300 es
precision highp float;

in vec4 v_color;
flat in float v_ownerId;
in vec2 v_localPos;
flat in float v_biomeId;
in float v_elevation;

uniform float u_time;

// Multiple Render Targets
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outOwner;

void main() {
    vec4 finalColor = v_color;
    
    // --- 7.4 Ambient Biome Animations ---
    // Water shimmer (biome 0 = ocean, 1 = lake)
    if (v_biomeId < 1.5) {
        float wave = sin(gl_FragCoord.x * 0.05 + u_time * 3.0) * 0.5 + 0.5;
        wave *= sin(gl_FragCoord.y * 0.07 + u_time * 2.0) * 0.5 + 0.5;
        finalColor.rgb += vec3(0.02, 0.04, 0.08) * wave;
    }
    // Volcanic flicker (biome 13)
    else if (v_biomeId > 12.5 && v_biomeId < 13.5) {
        float flicker = sin(u_time * 8.0 + gl_FragCoord.x * 0.1) * 0.5 + 0.5;
        flicker *= sin(u_time * 12.0 + gl_FragCoord.y * 0.15) * 0.5 + 0.5;
        finalColor.r += flicker * 0.15;
        finalColor.g += flicker * 0.05;
    }
    // Magic Forest pulse (biome 14)
    else if (v_biomeId > 13.5 && v_biomeId < 14.5) {
        float pulse = sin(u_time * 1.5) * 0.5 + 0.5;
        finalColor.rgb += vec3(0.06, 0.02, 0.10) * pulse;
    }
    // Crystal Caves shimmer (biome 15)
    else if (v_biomeId > 14.5 && v_biomeId < 15.5) {
        float shimmer = sin(u_time * 4.0 + gl_FragCoord.x * 0.2 + gl_FragCoord.y * 0.15);
        finalColor.rgb += vec3(0.05, 0.12, 0.15) * max(shimmer, 0.0);
    }
    // Snow sparkle (biome 10)
    else if (v_biomeId > 9.5 && v_biomeId < 10.5) {
        float sparkle = pow(sin(u_time * 6.0 + gl_FragCoord.x * 0.3) * sin(u_time * 7.0 + gl_FragCoord.y * 0.4), 8.0);
        finalColor.rgb += vec3(0.2, 0.2, 0.25) * sparkle;
    }

    // --- 7.5 Improved Hex Shading ---
    float distFromCenter = length(v_localPos);
    
    // Hex edge darkening
    float edgeDarken = smoothstep(0.75, 1.0, distFromCenter) * 0.25;
    finalColor.rgb *= (1.0 - edgeDarken);
    
    // Height-based shadowing
    if (v_elevation > 0.0) {
        float heightShade = (v_elevation - 0.5) * 0.3;
        finalColor.rgb += vec3(heightShade);
    }
    
    // Inner glow for owned cells
    if (v_ownerId > 0.0) {
        float innerGlow = smoothstep(0.6, 0.0, distFromCenter) * 0.08;
        finalColor.rgb += vec3(innerGlow);
    }
    
    finalColor.rgb = clamp(finalColor.rgb, 0.0, 1.0);

    outColor = finalColor;
    // Map ownerId (e.g. 0-64) to [0, 1] range. 
    // If ownerId is -1 (unclaimed), it becomes 0.0.
    // So we add 1 and divide by 255.0
    outOwner = vec4((v_ownerId + 1.0) / 255.0, 0.0, 0.0, 1.0);
}
`;

// --- Post-Processing SDF Border Shaders ---
export const BorderVertexShader = `#version 300 es
layout(location = 0) in vec2 a_position;
out vec2 v_uv;

void main() {
    v_uv = a_position * 0.5 + 0.5; // Map [-1, 1] to [0, 1]
    gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

export const BorderFragmentShader = `#version 300 es
precision highp float;

in vec2 v_uv;
uniform sampler2D u_colorTex; // Rendered hex map
uniform sampler2D u_ownerTex; // R channel is (owner_id + 1) / 255.0
uniform vec2 u_resolution;
uniform float u_time;

out vec4 outColor;

void main() {
    vec4 baseColor = texture(u_colorTex, v_uv);
    float centerOwner = texture(u_ownerTex, v_uv).r;
    
    // Unclaimed is exactly 0.0 (since -1 + 1 = 0 / 255 = 0.0)
    // Actually if owner = -1, we map it to 0.0 in the renderer.
    
    vec2 texelSize = 1.0 / u_resolution;
    
    // Sample neighbors (up, down, left, right)
    float u = texture(u_ownerTex, v_uv + vec2(0.0, texelSize.y)).r;
    float d = texture(u_ownerTex, v_uv + vec2(0.0, -texelSize.y)).r;
    float l = texture(u_ownerTex, v_uv + vec2(-texelSize.x, 0.0)).r;
    float r = texture(u_ownerTex, v_uv + vec2(texelSize.x, 0.0)).r;
    
    bool isBorder = false;
    bool isContested = false;
    
    // If any neighbor differs from center, we are on a border
    if (u != centerOwner || d != centerOwner || l != centerOwner || r != centerOwner) {
        isBorder = true;
        // If center is owned, and neighbor is owned by SOMEONE ELSE, it's contested.
        if (centerOwner > 0.0) {
            if ((u > 0.0 && u != centerOwner) || 
                (d > 0.0 && d != centerOwner) || 
                (l > 0.0 && l != centerOwner) || 
                (r > 0.0 && r != centerOwner)) {
                isContested = true;
            }
        }
    }
    
    if (isBorder) {
        if (isContested) {
            // Contested border glow! Pulsing orange/red
            float pulse = sin(u_time * 5.0) * 0.5 + 0.5;
            vec4 glowColor = vec4(1.0, 0.4 + pulse * 0.4, 0.1, 1.0);
            outColor = mix(baseColor, glowColor, 0.8);
        } else {
            // Normal border (Unclaimed to Nation)
            outColor = mix(baseColor, vec4(0.0, 0.0, 0.0, 1.0), 0.7);
        }
    } else {
        outColor = baseColor;
    }
}
`;

// --- Simple Whiteout Flash Shader ---
export const FlashFragmentShader = `#version 300 es
precision mediump float;
uniform vec4 u_color; // (r, g, b, alpha)
out vec4 outColor;

void main() {
    outColor = u_color;
}
`;

// --- Particle Shaders ---

export const ParticleVertexShader = `#version 300 es
layout(location = 0) in vec2 a_quadVertex;      // [-0.5, 0.5] quad
layout(location = 1) in vec2 a_particlePos;     // World position
layout(location = 2) in float a_particleLife;   // [0..1] remaining
layout(location = 3) in float a_particleSize;   // World-space radius
layout(location = 4) in vec4 a_particleColor;   // RGBA tint
layout(location = 5) in float a_particleType;   // Sprite atlas index

uniform mat3 u_projection; // Camera MVP

out vec2 v_uv;
out vec4 v_color;
out float v_life;

void main() {
    // Billboard: scale quad by size, position in world
    vec2 worldPos = a_particlePos + a_quadVertex * a_particleSize;
    vec3 clipPos = u_projection * vec3(worldPos, 1.0);
    gl_Position = vec4(clipPos.xy, 0.0, 1.0);
    
    // UV from quad vertex + atlas offset
    float atlasCol = mod(a_particleType, 4.0);
    float atlasRow = floor(a_particleType / 4.0);
    v_uv = (a_quadVertex + 0.5) * 0.25 + vec2(atlasCol, atlasRow) * 0.25;
    
    v_color = a_particleColor;
    v_life = a_particleLife;
}
`;

export const ParticleFragmentShader = `#version 300 es
precision mediump float;

in vec2 v_uv;
in vec4 v_color;
in float v_life;

// uniform sampler2D u_particleAtlas; // Unused for now

// Multiple Render Targets (we only really need to write to color for particles, but MRT requires we output to both)
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outOwner;

void main() {
    // Procedural soft circle:
    float dist = length(v_uv - 0.5) * 2.0; // 0 at center, 1 at edge
    float softAlpha = 1.0 - smoothstep(0.5, 1.0, dist);
    
    // Fade out as life decreases
    float alpha = softAlpha * v_color.a * smoothstep(0.0, 0.2, v_life);
    outColor = vec4(v_color.rgb * alpha, alpha); // Premultiplied alpha
    
    // Don't modify ownership
    outOwner = vec4(0.0);
}
`;
