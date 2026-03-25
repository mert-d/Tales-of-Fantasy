// engine/map-modes.js

export const BIOME_NAMES = [
    'Ocean', 'Lake', 'Beach', 'Desert', 'Savanna', 'Grassland',
    'Forest', 'Rainforest', 'Taiga', 'Tundra', 'Snow', 'Mountain',
    'Swamp', 'Volcanic', 'Magic Forest', 'Crystal Caves',
    'Corrupted Wastes', 'Glowing Underdark'
];

// --- Terrain Palette ---
// Maps to BIOME_ constants in constants.rs
export const BiomeColors = [
    [20, 50, 100, 255],   // 0: OCEAN (Deep Blue)
    [40, 90, 160, 255],   // 1: LAKE
    [230, 210, 150, 255], // 2: BEACH (Sand)
    [210, 180, 120, 255], // 3: DESERT
    [180, 190, 100, 255], // 4: SAVANNA (Dry green)
    [100, 180, 80, 255],  // 5: GRASSLAND (Vibrant Green)
    [40, 130, 50, 255],   // 6: FOREST (Dark Green)
    [20, 100, 40, 255],   // 7: RAINFOREST (Very Dark Green)
    [120, 160, 140, 255], // 8: TAIGA (Blueish green)
    [180, 200, 210, 255], // 9: TUNDRA
    [240, 250, 255, 255], // 10: SNOW
    [130, 130, 140, 255], // 11: MOUNTAIN (Grey)
    [70, 90, 60, 255],    // 12: SWAMP (Murky)
    [100, 40, 40, 255],   // 13: VOLCANIC (Dark Red/Ash)
    [140, 80, 200, 255],  // 14: MAGIC_FOREST (Purple/Pink)
    [80, 220, 250, 255],  // 15: CRYSTAL_CAVES (Cyan)
    [60, 30, 80, 255],    // 16: CORRUPTED_WASTES (Dark Purple)
    [30, 40, 80, 255],    // 17: GLOWING_UNDERDARK (Neon dark blue)
];

// --- Political Palette Generator ---
// Generate 64 visually distinct, pleasant colors using Golden Ratio HSL
export const NationColors = [];
(function initNationColors() {
    const goldenRatioConjugate = 0.618033988749895;
    let h = 0.4; // Start hue
    
    // Add an empty/unclaimed color at index 0 (which will map to owner_id -1 later)
    NationColors.push([30, 34, 42, 255]); // --panel-bg-ish
    
    for (let i = 0; i < 64; i++) {
        h += goldenRatioConjugate;
        h %= 1;
        // HSL to RGB
        const rgb = hslToRgb(h, 0.6, 0.5);
        NationColors.push([rgb[0], rgb[1], rgb[2], 255]);
    }
})();

export const RELIGION_NAMES = [
    'None', 'Solar', 'Nature', 'War', 'Arcane',
    'Trade', 'Death', 'Forge', 'Sea'
];

export const ReligionColors = [
    [40, 44, 52, 255],      // 0: NONE (Dark blue-grey)
    [255, 225, 60, 255],    // 1: SOLAR (Golden Yellow)
    [80, 210, 110, 255],    // 2: NATURE (Vibrant light green)
    [220, 50, 50, 255],     // 3: WAR (Fire red)
    [160, 80, 240, 255],    // 4: ARCANE (Neon Purple)
    [255, 170, 50, 255],    // 5: TRADE (Amber/Gold)
    [100, 40, 110, 255],    // 6: DEATH (Deep Shadow Purple)
    [210, 110, 40, 255],    // 7: FORGE (Burning Orange/Bronze)
    [50, 160, 255, 255],    // 8: SEA (Sky Blue)
];

function hslToRgb(h, s, l) {
    let r, g, b;
    if (s === 0) {
        r = g = b = l; // achromatic
    } else {
        const hue2rgb = (p, q, t) => {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1/6) return p + (q - p) * 6 * t;
            if (t < 1/2) return q;
            if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
            return p;
        };
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        r = hue2rgb(p, q, h + 1/3);
        g = hue2rgb(p, q, h);
        b = hue2rgb(p, q, h - 1/3);
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

// Map Mode Enum
export const MapMode = {
    TERRAIN: 0,
    POLITICAL: 1,
    LOGISTICS: 2,
    CULTURAL: 3,
    RELIGION: 4,
    ECONOMY: 5
};

/**
 * Gets the RGBA color for a specific cell based on the current MapMode.
 * 
 * @param {number} mode - MapMode enum
 * @param {number} index - Cell index
 * @param {Object} buffers - Dynamic buffers from DLL (biome, owner, supply, etc)
 * @param {Object} nations - (Optional) Current nation metadata state 
 * @returns {Array} [r, g, b, a] as normalized floats [0..1]
 */
export function getCellColor(mode, index, buffers, nations = null) {
    let r, g, b, a = 1.0;
    
    // Default fallbacks in case buffer is missing
    if (!buffers.biome) return [0, 0, 0, 1];

    if (mode === MapMode.TERRAIN) {
        const biome = buffers.biome[index];
        const color = BiomeColors[biome] || BiomeColors[0];
        
        r = color[0] / 255.0;
        g = color[1] / 255.0;
        b = color[2] / 255.0;
        
        // Height shading
        if (buffers.elevation) {
            const elev = buffers.elevation[index];
            // slight darkening/lightening based on elevation curve
            const shade = (elev - 0.5) * 0.4;
            r += shade; g += shade; b += shade;
        }
        
    } else if (mode === MapMode.POLITICAL) {
        const owner = buffers.owner ? buffers.owner[index] : -1;
        // Shift owner_id by +1 because -1 is unclaimed -> index 0
        const color = NationColors[owner + 1] || NationColors[0];
        
        r = color[0] / 255.0;
        g = color[1] / 255.0;
        b = color[2] / 255.0;
        
        // If terrain is ocean/lake, we might still want to show water instead of nation color
        // or blend it. Let's blend water with a 0.2 alpha over it.
        const biome = buffers.biome[index];
        if (biome === 0 || biome === 1) { // OCEAN / LAKE
            r = r * 0.2 + (BiomeColors[biome][0]/255.0) * 0.8;
            g = g * 0.2 + (BiomeColors[biome][1]/255.0) * 0.8;
            b = b * 0.2 + (BiomeColors[biome][2]/255.0) * 0.8;
        }
        
    } else if (mode === MapMode.LOGISTICS) {
        const supply = buffers.supply ? buffers.supply[index] : 0;
        
        // Heatmap: 0 (Red) -> 0.5 (Yellow) -> 1.0 (Green)
        if (supply > 0.5) {
            const t = (supply - 0.5) * 2.0;
            r = 1.0 - t;
            g = 1.0;
            b = 0.0;
        } else {
            const t = supply * 2.0;
            r = 1.0;
            g = t;
            b = 0.0;
        }
        
        // Darken unowned/ocean cells
        const owner = buffers.owner ? buffers.owner[index] : -1;
        if (owner === -1) {
            r *= 0.2; g *= 0.2; b *= 0.2;
        }
        
    } else if (mode === MapMode.CULTURAL) {
        if (!buffers.culture) {
            r = 0.2; g = 0.2; b = 0.2;
        } else {
            const culture = buffers.culture[index];
            const color = NationColors[culture + 1] || NationColors[0];
            r = color[0] / 255.0;
            g = color[1] / 255.0;
            b = color[2] / 255.0;

            const owner = buffers.owner ? buffers.owner[index] : -1;
            // Shading: if culture mismatches owner, it's contested/under assimilation
            if (owner !== -1 && culture !== owner) {
                // Dim it to show it's "foreign"
                r *= 0.6; g *= 0.6; b *= 0.6;
            } else if (owner === -1) {
                // Ocean/unowned is very dark
                r *= 0.15; g *= 0.15; b *= 0.15;
            }
        }
    } else if (mode === MapMode.RELIGION) {
        if (!buffers.religion) {
            r = 0.1; g = 0.1; b = 0.1;
        } else {
            const rel = buffers.religion[index];
            const color = ReligionColors[rel] || ReligionColors[0];
            r = color[0] / 255.0;
            g = color[1] / 255.0;
            b = color[2] / 255.0;

            // Darken unowned/water
            const owner = buffers.owner ? buffers.owner[index] : -1;
            if (owner === -1) {
                r *= 0.2; g *= 0.2; b *= 0.2;
            } else {
                // Subtly brighten temples
                if (buffers.buildings && (buffers.buildings[index] & (1 << 5))) { // BLD_TEMPLE
                    r = Math.min(1.0, r + 0.2);
                    g = Math.min(1.0, g + 0.2);
                    b = Math.min(1.0, b + 0.2);
                }
            }
        }
    } else if (mode === MapMode.ECONOMY) {
        if (!buffers.goldOutput) {
            r = 0.1; g = 0.1; b = 0.1;
        } else {
            const gold = buffers.goldOutput[index];
            const owner = buffers.owner ? buffers.owner[index] : -1;
            
            if (owner === -1) {
                // Unowned: dark grey
                r = 0.1; g = 0.1; b = 0.1;
            } else {
                // Heatmap: dark red (poor, 0) -> orange (5) -> yellow (15) -> green (rich, 30+)
                const t = Math.min(gold / 30.0, 1.0);
                if (t < 0.33) {
                    const s = t / 0.33;
                    r = 0.6 + 0.4 * s;  // dark red -> red-orange
                    g = s * 0.4;
                    b = 0.0;
                } else if (t < 0.66) {
                    const s = (t - 0.33) / 0.33;
                    r = 1.0 - s * 0.3;  // orange -> yellow
                    g = 0.4 + s * 0.6;
                    b = 0.0;
                } else {
                    const s = (t - 0.66) / 0.34;
                    r = 0.7 - s * 0.5;  // yellow -> green
                    g = 1.0;
                    b = s * 0.2;
                }
            }
        }
    }
    
    // Clamp
    r = Math.max(0, Math.min(1, r));
    g = Math.max(0, Math.min(1, g));
    b = Math.max(0, Math.min(1, b));
    
    return [r, g, b, a];
}
