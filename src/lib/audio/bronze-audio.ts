/**
 * Procedural Web Audio API bronze resonator: synthesizes ancient metallic
 * percussion (gongs, chimes, and shimmers) entirely in software.
 *
 * Zero external audio assets (.mp3/.wav). Zero downloads.
 * Initializes AudioContext strictly on explicit user interaction.
 * Defaults to muted with user preference persisted in localStorage.
 */

const STORAGE_KEY = "agamemnon_audio_muted";

// Classical inharmonic metallic ratios for cast bronze bells & gongs
const BRONZE_RATIOS = [1.0, 1.414, 1.982, 2.756, 3.818] as const;
const BRONZE_GAINS = [0.45, 0.25, 0.15, 0.1, 0.05] as const;
const BASE_FREQ = 146.83; // D3 note — deep resonant bronze fundamental

function safeStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

class BronzeAudioEngine {
  private ctx: AudioContext | null = null;
  private isMuted = true;
  private lastOrbitSound = 0;

  constructor() {
    const storage = safeStorage();
    if (storage) {
      try {
        const stored = storage.getItem(STORAGE_KEY);
        // Default to muted unless user explicitly unmuted previously
        this.isMuted = stored === null ? true : stored === "true";
      } catch {
        this.isMuted = true;
      }
    }
  }

  get muted(): boolean {
    return this.isMuted;
  }

  setMuted(muted: boolean): boolean {
    this.isMuted = muted;
    const storage = safeStorage();
    if (storage) {
      try {
        storage.setItem(STORAGE_KEY, String(muted));
      } catch {
        // Ignore localStorage failure in private browsing
      }
    }
    return this.isMuted;
  }

  toggleMuted(): boolean {
    return this.setMuted(!this.isMuted);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return null;
      this.ctx = new AudioContextClass();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  /**
   * Resonant bronze gong strike with exponential decay.
   * Triggered on completion, beacon clicks, or model discovery.
   */
  playBronzeGong(pitchMultiplier = 1.0, durationSeconds = 2.8): void {
    if (this.isMuted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.35, now);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSeconds);
    masterGain.connect(ctx.destination);

    // Warm low-pass filter to simulate acoustic absorption of ancient bronze
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(3200, now);
    filter.frequency.exponentialRampToValueAtTime(450, now + durationSeconds);
    filter.connect(masterGain);

    for (let i = 0; i < BRONZE_RATIOS.length; i += 1) {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();

      const freq = BASE_FREQ * BRONZE_RATIOS[i] * pitchMultiplier;
      osc.type = i === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, now);

      // Higher inharmonics decay much faster than the fundamental
      const decayTime = durationSeconds / (1 + i * 0.7);
      oscGain.gain.setValueAtTime(BRONZE_GAINS[i], now);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, now + decayTime);

      osc.connect(oscGain);
      oscGain.connect(filter);

      osc.start(now);
      osc.stop(now + decayTime + 0.1);
    }
  }

  /**
   * Subtle metallic shimmer during camera rotation/orbit.
   * Throttled to avoid acoustic clutter.
   */
  playOrbitShimmer(): void {
    if (this.isMuted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastOrbitSound < 280) return;
    this.lastOrbitSound = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    gain.connect(ctx.destination);

    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33 + Math.random() * 40, now); // D5 pitch with subtle jitter
    osc.connect(gain);

    osc.start(now);
    osc.stop(now + 0.4);
  }
}

export const bronzeAudio = new BronzeAudioEngine();
