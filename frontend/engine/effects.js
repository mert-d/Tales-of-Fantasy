// frontend/engine/effects.js

export class EffectsManager {
    constructor() {
        this.shakeIntensity = 0;
        this.shakeDecay = 8.0;
        this.shakeOffset = { x: 0, y: 0 };
        
        this.flashAlpha = 0;
        this.flashDecay = 2.0;
    }
    
    // Trigger a camera screen shake
    triggerShake(intensity) {
        this.shakeIntensity = intensity;
    }
    
    // Trigger a whiteout flash
    triggerFlash() {
        this.flashAlpha = 1.0;
    }
    
    update(dt) {
        // Shake: random offset, exponential decay
        if (this.shakeIntensity > 0.01) {
            this.shakeOffset.x = (Math.random() - 0.5) * this.shakeIntensity;
            this.shakeOffset.y = (Math.random() - 0.5) * this.shakeIntensity;
            this.shakeIntensity *= Math.exp(-this.shakeDecay * dt);
        } else {
            this.shakeOffset.x = 0;
            this.shakeOffset.y = 0;
            this.shakeIntensity = 0;
        }
        
        // Flash: linear fade
        if (this.flashAlpha > 0) {
            this.flashAlpha = Math.max(0, this.flashAlpha - this.flashDecay * dt);
        }
    }
}
