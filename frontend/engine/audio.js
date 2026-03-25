// frontend/engine/audio.js

export class AudioEngine {
    constructor() {
        this.ctx = null;           // AudioContext 
        this.masterGain = null;    // Master volume node
        this.sfxGain = null;       // SFX sub-bus
        this.musicGain = null;     // Music sub-bus
        this.muted = false;
        this.sfxVolume = 0.5;      // 0.0 - 1.0
        this.musicVolume = 0.3;    // 0.0 - 1.0
        this.currentLayer = 0;     // 0=Peaceful, 1=Tense, 2=Epic
        this.ambientNodes = [];    // Currently playing ambient oscillators
        this.ambientGain = null;   // Master gain for current ambient layer
        this.initialized = false;
        
        // Anti-spam throttling
        this.lastPlayedTime = {};
        this.cooldowns = {
            cell_conquered: 500,     
            building_constructed: 1000,
            battle: 800,
            culture_assimilated: 5000, 
            default: 200              
        };
    }

    init() {
        if (this.initialized && this.ctx && this.ctx.state === 'running') return;

        if (!this.ctx) {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
            
            // Setup routing
            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = 1.0;
            this.masterGain.connect(this.ctx.destination);
            
            this.sfxGain = this.ctx.createGain();
            this.sfxGain.gain.value = this.sfxVolume;
            this.sfxGain.connect(this.masterGain);
            
            this.musicGain = this.ctx.createGain();
            this.musicGain.gain.value = this.musicVolume;
            this.musicGain.connect(this.masterGain);
        }

        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }

        this.initialized = true;
        
        // Start initial ambient loop
        this.playAmbient(this.currentLayer);
    }

    toggleMute() {
        this.muted = !this.muted;
        if (this.masterGain) {
            this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1.0, this.ctx.currentTime);
        }
    }

    setSfxVolume(v) {
        this.sfxVolume = Math.max(0, Math.min(1, v));
        if (this.sfxGain) {
            this.sfxGain.gain.setValueAtTime(this.sfxVolume, this.ctx.currentTime);
        }
    }

    setMusicVolume(v) {
        this.musicVolume = Math.max(0, Math.min(1, v));
        if (this.musicGain) {
            this.musicGain.gain.setValueAtTime(this.musicVolume, this.ctx.currentTime);
        }
    }

    playSound(name, volume = 1.0) {
        if (!this.initialized || this.muted || !this.ctx) return;
        
        const now = this.ctx.currentTime;
        const cooldown = this.cooldowns[name] || this.cooldowns.default;
        
        // Use performance.now() for high-res throttling check
        const pNow = performance.now();
        if (this.lastPlayedTime[name] && (pNow - this.lastPlayedTime[name]) < cooldown) {
            return;
        }
        this.lastPlayedTime[name] = pNow;

        switch (name) {
            case 'nation_spawned': this._synthNationSpawned(volume); break;
            case 'tech_unlocked': this._synthTechUnlocked(volume); break;
            case 'magic_unlocked': this._synthMagicUnlocked(volume); break;
            case 'building_constructed': this._synthBuildingConstructed(volume); break;
            case 'cell_conquered': this._synthCellConquered(volume); break;
            case 'rebellion': this._synthRebellion(volume); break;
            case 'war_declared': this._synthWarDeclared(volume); break;
            case 'alliance_formed': this._synthAllianceFormed(volume); break;
            case 'peace_treaty': this._synthPeaceTreaty(volume); break;
            case 'battle': this._synthBattle(volume); break;
            case 'meteor_strike': this._synthMeteorStrike(volume); break;
            case 'raise_mountain': this._synthRaiseMountain(volume); break;
            case 'plague': this._synthPlague(volume); break;
            case 'famine': this._synthFamine(volume); break;
            case 'bless': this._synthBless(volume); break;
            // No default, silently ignore unmapped events like culture_assimilated or terraform
        }
    }

    setMusicLayer(layer) {
        if (!this.initialized || !this.ctx || this.currentLayer === layer) return;
        
        console.log(`AudioEngine: Crossfading ambient layer ${this.currentLayer} -> ${layer}`);
        
        const oldGain = this.ambientGain;
        const oldNodes = [...this.ambientNodes]; // clone array
        
        if (oldGain) {
            // Fade out old
            oldGain.gain.cancelScheduledValues(this.ctx.currentTime);
            oldGain.gain.setValueAtTime(oldGain.gain.value, this.ctx.currentTime);
            oldGain.gain.linearRampToValueAtTime(0.001, this.ctx.currentTime + 3.0);
            
            // Schedule cleanup
            setTimeout(() => {
                oldNodes.forEach(n => {
                    try { n.stop(); n.disconnect(); } catch (e) {}
                });
                try { oldGain.disconnect(); } catch(e) {}
            }, 3500);
        }

        this.currentLayer = layer;
        this.ambientNodes = [];
        this.playAmbient(layer);
    }
    
    // --- Ambient Generators ---
    
    playAmbient(layer) {
        const now = this.ctx.currentTime;
        
        this.ambientGain = this.ctx.createGain();
        this.ambientGain.gain.setValueAtTime(0.001, now);
        this.ambientGain.gain.linearRampToValueAtTime(1.0, now + 3.0);
        this.ambientGain.connect(this.musicGain);

        if (layer === 0) {
            // Peaceful LFO Drone
            const freqs = [130.81, 164.81, 196.00]; // C3, E3, G3
            freqs.forEach(f => {
                const osc = this.ctx.createOscillator();
                osc.type = 'sine';
                osc.frequency.value = f;
                
                const lfo = this.ctx.createOscillator();
                lfo.type = 'sine';
                lfo.frequency.value = 0.5 + (Math.random() * 0.2); // Slow wobble
                
                const lfoGain = this.ctx.createGain();
                lfoGain.gain.value = 5.0; // +/- 5Hz
                
                lfo.connect(lfoGain);
                lfoGain.connect(osc.frequency);
                
                const vol = this.ctx.createGain();
                vol.gain.value = 0.15;
                
                osc.connect(vol);
                vol.connect(this.ambientGain);
                
                osc.start(now);
                lfo.start(now);
                
                this.ambientNodes.push(osc, lfo, lfoGain, vol);
            });
        } 
        else if (layer === 1) {
            // Tense - Add minor 3rd and slow noisebed
            const freqs = [130.81, 155.56, 196.00]; // C3, Eb3, G3
            freqs.forEach(f => {
                const osc = this.ctx.createOscillator();
                osc.type = 'triangle';
                osc.frequency.value = f;
                
                const vol = this.ctx.createGain();
                vol.gain.value = 0.1;
                
                osc.connect(vol);
                vol.connect(this.ambientGain);
                
                osc.start(now);
                this.ambientNodes.push(osc, vol);
            });
            
            // Rumble noise
            const bufferSize = this.ctx.sampleRate * 2.0; 
            const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                data[i] = (Math.random() * 2 - 1) * 0.5;
            }
            const noise = this.ctx.createBufferSource();
            noise.buffer = buffer;
            noise.loop = true;
            
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 100;
            
            const nVol = this.ctx.createGain();
            nVol.gain.value = 0.2;
            
            noise.connect(filter);
            filter.connect(nVol);
            nVol.connect(this.ambientGain);
            
            noise.start(now);
            this.ambientNodes.push(noise, filter, nVol);
        }
        else if (layer === 2) {
            // Epic - Full stack + pulse
            const freqs = [65.41, 130.81, 155.56, 196.00, 261.63]; // C2, C3, Eb3, G3, C4
            freqs.forEach((f, i) => {
                const osc = this.ctx.createOscillator();
                osc.type = i === 0 ? 'sawtooth' : 'triangle';
                osc.frequency.value = f;
                
                const vol = this.ctx.createGain();
                vol.gain.value = i === 0 ? 0.2 : 0.1;
                
                osc.connect(vol);
                vol.connect(this.ambientGain);
                
                osc.start(now);
                this.ambientNodes.push(osc, vol);
            });
            
            // LFO for pulse
            const pulse = this.ctx.createOscillator();
            pulse.type = 'sine';
            pulse.frequency.value = 2.0; // 120BPM
            
            const pulseGain = this.ctx.createGain();
            pulseGain.gain.value = 0.1;
            
            pulse.connect(pulseGain);
            // We connect the pulse to a dedicated node if we wanted tremelo, but for simplicity
            // just layering it is fine.
            pulse.start(now);
            this.ambientNodes.push(pulse, pulseGain);
        }
    }

    // --- SFX Synthesizers ---
    
    _synthNationSpawned(v) {
        const now = this.ctx.currentTime;
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(v * 0.3, now + 0.05);
        env.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
        
        [261.63, 329.63, 392.00].forEach(f => {
            const osc = this.ctx.createOscillator();
            osc.type = 'triangle';
            osc.frequency.value = f;
            osc.connect(env);
            osc.start(now);
            osc.stop(now + 0.8);
        });
        env.connect(this.sfxGain);
    }

    _synthTechUnlocked(v) {
        const now = this.ctx.currentTime;
        [523.25, 659.25, 783.99, 1046.50].forEach((f, i) => { // C5, E5, G5, C6
            const t = now + (i * 0.15);
            const osc = this.ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.value = f;
            
            const env = this.ctx.createGain();
            env.gain.setValueAtTime(0, t);
            env.gain.linearRampToValueAtTime(v * 0.4, t + 0.05);
            env.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
            
            osc.connect(env);
            env.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + 0.4);
        });
    }

    _synthMagicUnlocked(v) {
        const now = this.ctx.currentTime;
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(v * 0.2, now + 0.1);
        env.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
        env.connect(this.sfxGain);

        // Detuned sines
        const osc1 = this.ctx.createOscillator(); osc1.type = 'sine'; osc1.frequency.value = 880;
        const osc2 = this.ctx.createOscillator(); osc2.type = 'sine'; osc2.frequency.value = 890;
        osc1.connect(env); osc2.connect(env);
        osc1.start(now); osc2.start(now);
        osc1.stop(now + 0.7); osc2.stop(now + 0.7);
        
        // High freq noise sparkle
        const bufferSize = this.ctx.sampleRate * 0.5;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;
        
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.value = 3000;
        
        noise.connect(filter);
        filter.connect(env);
        noise.start(now);
    }

    _synthBuildingConstructed(v) {
        const now = this.ctx.currentTime;
        const duration = 0.3;
        
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(40, now + duration);
        
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(v * 0.2, now); // quiet
        env.gain.exponentialRampToValueAtTime(0.001, now + duration);
        
        osc.connect(env);
        env.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + duration);
    }

    _synthCellConquered(v) {
        const now = this.ctx.currentTime;
        const duration = 0.4;
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(v * 0.15, now + 0.02);
        env.gain.exponentialRampToValueAtTime(0.001, now + duration);
        env.connect(this.sfxGain);

        const osc1 = this.ctx.createOscillator(); osc1.type = 'sawtooth'; osc1.frequency.value = 150;
        const osc2 = this.ctx.createOscillator(); osc2.type = 'sawtooth'; osc2.frequency.value = 155;
        osc1.connect(env); osc2.connect(env);
        osc1.start(now); osc2.start(now);
        osc1.stop(now + duration); osc2.stop(now + duration);
    }

    _synthRebellion(v) {
        const now = this.ctx.currentTime;
        const duration = 1.0;
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(v * 0.3, now + 0.1);
        env.gain.exponentialRampToValueAtTime(0.001, now + duration);
        env.connect(this.sfxGain);

        // B4 -> F4 tritone
        const osc = this.ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(493.88, now); // B4
        osc.frequency.setValueAtTime(349.23, now + 0.3); // F4
        
        osc.connect(env);
        osc.start(now);
        osc.stop(now + duration);
    }

    _synthWarDeclared(v) {
        const now = this.ctx.currentTime;
        // 3 heavy drum hits
        [0, 0.4, 0.8].forEach(offset => {
            const t = now + offset;
            const duration = 0.6;
            
            const osc = this.ctx.createOscillator();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(100, t);
            osc.frequency.exponentialRampToValueAtTime(30, t + duration);
            
            const env = this.ctx.createGain();
            env.gain.setValueAtTime(v * 0.5, t);
            env.gain.exponentialRampToValueAtTime(0.001, t + duration);
            
            osc.connect(env);
            env.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + duration);
        });
    }

    _synthAllianceFormed(v) {
        const now = this.ctx.currentTime;
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(v * 0.4, now + 0.2);
        env.gain.linearRampToValueAtTime(0.001, now + 1.2);
        env.connect(this.sfxGain);

        [261.63, 329.63].forEach(f => { // C4, E4
            const osc = this.ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.value = f;
            osc.connect(env);
            osc.start(now);
            osc.stop(now + 1.2);
        });
    }

    _synthPeaceTreaty(v) {
        const now = this.ctx.currentTime;
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(v * 0.3, now + 0.1);
        env.gain.linearRampToValueAtTime(0.001, now + 0.9);
        env.connect(this.sfxGain);

        [523.25, 659.25, 783.99].forEach(f => {
            const osc = this.ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.value = f;
            osc.connect(env);
            osc.start(now);
            osc.stop(now + 0.9);
        });
    }

    _synthBattle(v) {
        const now = this.ctx.currentTime;
        for(let i=0; i<4; i++) {
            const t = now + (i * 0.1);
            const duration = 0.05;
            
            const osc = this.ctx.createOscillator();
            osc.type = 'sawtooth';
            osc.frequency.value = 100 + Math.random() * 200;
            
            const env = this.ctx.createGain();
            env.gain.setValueAtTime(v * 0.1, t);
            env.gain.exponentialRampToValueAtTime(0.001, t + duration);
            
            osc.connect(env);
            env.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + duration);
        }
    }

    _synthMeteorStrike(v) {
        const now = this.ctx.currentTime;
        const duration = 1.5;
        
        const osc = this.ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(2000, now);
        osc.frequency.exponentialRampToValueAtTime(40, now + 0.5);
        
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(v * 0.5, now);
        env.gain.exponentialRampToValueAtTime(0.001, now + duration);
        
        osc.connect(env);
        env.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + duration);
    }

    _synthRaiseMountain(v) {
        const now = this.ctx.currentTime;
        const duration = 1.0;
        
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(40, now);
        osc.frequency.linearRampToValueAtTime(60, now + duration);
        
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(v * 0.4, now + 0.5);
        env.gain.linearRampToValueAtTime(0.001, now + duration);
        
        osc.connect(env);
        env.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + duration);
    }

    _synthPlague(v) {
        const now = this.ctx.currentTime;
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(v * 0.2, now + 0.3);
        env.gain.linearRampToValueAtTime(0.001, now + 1.5);
        env.connect(this.sfxGain);

        const osc1 = this.ctx.createOscillator(); osc1.type = 'sine'; osc1.frequency.value = 440;
        const osc2 = this.ctx.createOscillator(); osc2.type = 'sine'; osc2.frequency.value = 443;
        
        osc1.connect(env); osc2.connect(env);
        osc1.start(now); osc2.start(now);
        osc1.stop(now + 1.5); osc2.stop(now + 1.5);
    }

    _synthFamine(v) {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = 80;
        
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(v * 0.2, now + 0.4);
        env.gain.linearRampToValueAtTime(0.001, now + 1.2);
        
        osc.connect(env);
        env.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 1.2);
    }

    _synthBless(v) {
        const now = this.ctx.currentTime;
        const freqs = [261.63, 293.66, 329.63, 392.00, 523.25]; // C4 D4 E4 G4 C5
        
        freqs.forEach((f, i) => {
            const t = now + (i * 0.1);
            const duration = 0.6;
            
            const osc = this.ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.value = f;
            
            const env = this.ctx.createGain();
            env.gain.setValueAtTime(0, t);
            env.gain.linearRampToValueAtTime(v * 0.3, t + 0.05);
            env.gain.exponentialRampToValueAtTime(0.001, t + duration);
            
            osc.connect(env);
            env.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + duration);
        });
    }
}
