// js/audio.js — Lightweight Procedural Web Audio Synthesizer (Zero External Assets Needed)

export class AudioEngine {
    constructor() {
        this.ctx = null;
        this.muted = false;
        this.lastSoundTimes = {};
    }

    init() {
        if (this.ctx) {
            if (this.ctx.state === 'suspended') this.ctx.resume();
            return;
        }
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
    }

    toggleMute() {
        this.muted = !this.muted;
        return this.muted;
    }

    canPlay(key, minGapMs = 60) {
        if (this.muted) return false;
        if (!this.ctx) this.init();
        if (!this.ctx || this.ctx.state !== 'running') return false;
        const now = performance.now();
        if (this.lastSoundTimes[key] && now - this.lastSoundTimes[key] < minGapMs) return false;
        this.lastSoundTimes[key] = now;
        return true;
    }

    play(type) {
        if (!this.canPlay(type, type === 'arrow' || type === 'infect' ? 85 : 55)) return;
        const ctx = this.ctx;
        const t = ctx.currentTime;

        switch (type) {
            case 'build': {
                this._tone(t, 240, 380, 0.09, 'triangle', 0.14);
                this._tone(t + 0.05, 380, 520, 0.08, 'sine', 0.10);
                break;
            }
            case 'demolish': {
                this._tone(t, 300, 140, 0.12, 'sawtooth', 0.09);
                break;
            }
            case 'arrow': {
                this._tone(t, 760, 420, 0.055, 'triangle', 0.045);
                break;
            }
            case 'fireball': {
                this._noise(t, 0.18, 520, 0.11);
                this._tone(t, 160, 55, 0.18, 'sawtooth', 0.08);
                break;
            }
            case 'frost': {
                this._tone(t, 920, 1480, 0.16, 'sine', 0.07);
                this._tone(t + 0.04, 1280, 1920, 0.14, 'triangle', 0.05);
                break;
            }
            case 'dragon': {
                this._noise(t, 0.45, 700, 0.18);
                this._tone(t, 140, 62, 0.42, 'sawtooth', 0.14);
                break;
            }
            case 'meteor': {
                this._noise(t, 0.65, 320, 0.28);
                this._tone(t, 110, 28, 0.62, 'sawtooth', 0.22);
                break;
            }
            case 'breach': {
                this._noise(t, 0.22, 420, 0.18);
                this._tone(t, 190, 70, 0.22, 'square', 0.12);
                break;
            }
            case 'outbreak': {
                // Deep brass war horn
                this._tone(t, 110, 108, 0.65, 'sawtooth', 0.15);
                this._tone(t + 0.05, 165, 162, 0.55, 'triangle', 0.12);
                break;
            }
            case 'infect': {
                this._tone(t, 280, 175, 0.06, 'sawtooth', 0.03);
                break;
            }
            case 'victory': {
                const notes = [392, 493.88, 587.33, 783.99];
                notes.forEach((f, idx) => {
                    this._tone(t + idx * 0.11, f, f, 0.28, 'triangle', 0.14);
                });
                break;
            }
            case 'defeat': {
                const notes = [261.6, 233.08, 196.0, 146.83];
                notes.forEach((f, idx) => {
                    this._tone(t + idx * 0.16, f, f * 0.96, 0.34, 'sawtooth', 0.12);
                });
                break;
            }
            case 'relic': {
                this._tone(t, 523.25, 659.25, 0.12, 'sine', 0.14);
                this._tone(t + 0.1, 659.25, 1046.5, 0.22, 'triangle', 0.14);
                break;
            }
        }
    }

    _tone(start, f0, f1, dur, type, vol) {
        const ctx = this.ctx;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(f0, start);
        if (f1 !== f0) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), start + dur);
        }
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(vol, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.02);
    }

    _noise(start, dur, filterFreq, vol) {
        const ctx = this.ctx;
        const len = Math.floor(ctx.sampleRate * dur);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.45));
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(filterFreq, start);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(vol, start);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start(start);
    }
}
