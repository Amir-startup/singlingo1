// Lightweight Web Audio API sound effects — zero network latency, zero lag

class SoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private getCtx(): AudioContext | null {
    if (!this.enabled || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = "sine",
    gainVal = 0.08,
    delay = 0,
    endFreq?: number
  ) {
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playCorrect(combo = 1) {
    const shift = Math.min(combo - 1, 5) * 45;
    this.playTone(523.25 + shift, 0.14, "triangle", 0.09, 0);
    this.playTone(659.25 + shift, 0.16, "triangle", 0.09, 0.07);
    this.playTone(783.99 + shift, 0.24, "sine", 0.1, 0.14);
  }

  playMascotPop() {
    this.playTone(320, 0.14, "sine", 0.08, 0, 680);
    this.playTone(740, 0.16, "triangle", 0.06, 0.09, 980);
  }

  playWrong() {
    this.playTone(220, 0.18, "sawtooth", 0.045, 0, 150);
    this.playTone(170, 0.24, "triangle", 0.06, 0.1, 120);
  }

  playClick() {
    this.playTone(620, 0.05, "sine", 0.04, 0, 480);
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.24, "triangle", 0.09, idx * 0.09);
    });
  }

  playWheelTick() {
    this.playTone(880, 0.03, "square", 0.02, 0, 520);
  }
}

export const sound = new SoundEngine();
