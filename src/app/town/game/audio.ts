// 覇気タウン audio — original chiptune BGM + SE, all synthesized with WebAudio.
// Melody composed for this game (C major, 112 BPM, 8-bar loop).

// 8 bars x 8 eighth-notes. null = rest, 'hold' extends previous note. MIDI numbers.
const H = 'hold' as const;
type Step = number | null | typeof H;
const LEAD: Step[][] = [
  [76, 79, 81, H, 79, 76, 74, null], // E5 G5 A5 - G5 E5 D5
  [74, 79, 83, 81, 79, H, 74, null], // D5 G5 B5 A5 G5 - D5
  [72, 76, 79, H, 81, 79, 76, 74], // C5 E5 G5 - A5 G5 E5 D5
  [77, 81, 79, 76, 77, H, 72, null], // F5 A5 G5 E5 F5 - C5
  [74, 77, 81, 84, 81, H, 77, 76], // D5 F5 A5 C6 A5 - F5 E5
  [74, 79, 83, H, 81, 77, 74, null], // D5 G5 B5 - A5 F5 D5
  [76, 79, 84, 83, 79, 76, 79, H], // E5 G5 C6 B5 G5 E5 G5 -
  [77, 74, 71, 74, 79, 77, 74, null], // F5 D5 B4 D5 G5 F5 D5
];
// bass root per bar (MIDI), fifth played on beat 3
const BASS_ROOT = [48, 47, 45, 41, 38, 43, 40, 43]; // C3 B2 A2 F2 D2 G2 E2 G2
const BPM = 112;
const STEP_SEC = 60 / BPM / 2; // eighth note

function freq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class TownAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private seGain: GainNode | null = null;
  private timer: number | null = null;
  private nextStepTime = 0;
  private step = 0;
  private noiseBuf: AudioBuffer | null = null;
  private lastCoinAt = 0;
  muted = false;
  bgmOn = true;

  /** Must be called from a user gesture at least once. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.ctx.destination);
      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.5;
      this.bgmGain.connect(this.master);
      this.seGain = this.ctx.createGain();
      this.seGain.gain.value = 0.9;
      this.seGain.connect(this.master);
      const len = this.ctx.sampleRate * 0.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().then(() => this.startBgm()).catch(() => undefined);
    } else {
      this.startBgm();
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.03);
    }
  }

  setBgmOn(on: boolean) {
    this.bgmOn = on;
    if (on) this.startBgm();
    else this.stopBgm();
  }

  dispose() {
    this.stopBgm();
    if (this.ctx) void this.ctx.close().catch(() => undefined);
    this.ctx = null;
  }

  private startBgm() {
    if (!this.ctx || !this.bgmOn || this.timer !== null) return;
    this.nextStepTime = this.ctx.currentTime + 0.06;
    this.step = 0;
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  private stopBgm() {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private schedule() {
    if (!this.ctx) return;
    // after backgrounding, skip stale notes instead of bursting them
    if (this.nextStepTime < this.ctx.currentTime - 0.1) {
      this.nextStepTime = this.ctx.currentTime + 0.05;
    }
    while (this.nextStepTime < this.ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextStepTime);
      this.nextStepTime += STEP_SEC;
      this.step = (this.step + 1) % (8 * 8);
    }
  }

  private tone(
    dest: GainNode, type: OscillatorType, midi: number,
    at: number, dur: number, vol: number,
  ) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq(midi);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.008);
    g.gain.setValueAtTime(vol, at + Math.max(0.01, dur - 0.03));
    g.gain.linearRampToValueAtTime(0, at + dur);
    osc.connect(g).connect(dest);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  private noise(dest: GainNode, at: number, dur: number, vol: number, highpass: number) {
    if (!this.ctx || !this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = highpass;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(filter).connect(g).connect(dest);
    src.start(at, Math.random() * 0.3);
    src.stop(at + dur + 0.02);
  }

  private playStep(step: number, at: number) {
    if (!this.bgmGain) return;
    const bar = Math.floor(step / 8);
    const s = step % 8;
    const note = LEAD[bar][s];
    if (typeof note === 'number') {
      // duration: until next non-hold step
      let len = 1;
      for (let i = 1; i <= 4; i++) {
        const n = LEAD[Math.floor(((step + i) % 64) / 8)][(step + i) % 8];
        if (n === H) len++;
        else break;
      }
      this.tone(this.bgmGain, 'square', note, at, STEP_SEC * len * 0.92, 0.045);
      // soft echo harmony a third below, quieter, on longer notes
      if (len >= 2) this.tone(this.bgmGain, 'triangle', note - 4, at, STEP_SEC * len * 0.9, 0.02);
    }
    if (s === 0) this.tone(this.bgmGain, 'triangle', BASS_ROOT[bar], at, STEP_SEC * 3.6, 0.11);
    if (s === 4) this.tone(this.bgmGain, 'triangle', BASS_ROOT[bar] + 7, at, STEP_SEC * 3.6, 0.09);
    if (s % 2 === 1) this.noise(this.bgmGain, at, 0.03, 0.018, 6000); // offbeat hat
    if (s === 0 || s === 4) this.noise(this.bgmGain, at, 0.05, 0.012, 900); // soft kick-ish thump
  }

  // --- SE ---
  private seReady(): boolean {
    return !!this.ctx && !!this.seGain && this.ctx.state === 'running';
  }

  coin() {
    if (!this.seReady() || !this.ctx || !this.seGain) return;
    const now = performance.now();
    if (now - this.lastCoinAt < 140) return; // throttle simultaneous sales
    this.lastCoinAt = now;
    const t = this.ctx.currentTime;
    this.tone(this.seGain, 'square', 88, t, 0.07, 0.05); // E6
    this.tone(this.seGain, 'square', 95, t + 0.06, 0.14, 0.05); // B6
  }

  heart() {
    if (!this.seReady() || !this.ctx || !this.seGain) return;
    const t = this.ctx.currentTime;
    this.tone(this.seGain, 'sine', 84, t, 0.09, 0.06);
    this.tone(this.seGain, 'sine', 88, t + 0.07, 0.12, 0.06);
  }

  button() {
    if (!this.seReady() || !this.ctx || !this.seGain) return;
    this.tone(this.seGain, 'square', 79, this.ctx.currentTime, 0.05, 0.035);
  }

  build() {
    if (!this.seReady() || !this.ctx || !this.seGain) return;
    const t = this.ctx.currentTime;
    this.tone(this.seGain, 'triangle', 43, t, 0.18, 0.14);
    this.noise(this.seGain, t, 0.16, 0.06, 500);
    this.tone(this.seGain, 'square', 72, t + 0.1, 0.1, 0.05);
    this.tone(this.seGain, 'square', 76, t + 0.18, 0.14, 0.05);
  }

  levelUp() {
    if (!this.seReady() || !this.ctx || !this.seGain) return;
    const t = this.ctx.currentTime;
    [72, 76, 79, 84].forEach((n, i) => {
      if (this.seGain) this.tone(this.seGain, 'square', n, t + i * 0.08, 0.16, 0.055);
    });
  }

  fanfare() {
    if (!this.seReady() || !this.ctx || !this.seGain) return;
    const t = this.ctx.currentTime;
    [72, 76, 79, 84, 79, 84, 88].forEach((n, i) => {
      if (this.seGain) this.tone(this.seGain, 'square', n, t + i * 0.11, 0.22, 0.06);
    });
    this.noise(this.seGain, t + 0.2, 0.5, 0.02, 7000);
  }

  error() {
    if (!this.seReady() || !this.ctx || !this.seGain) return;
    const t = this.ctx.currentTime;
    this.tone(this.seGain, 'square', 55, t, 0.12, 0.05);
    this.tone(this.seGain, 'square', 53, t + 0.1, 0.16, 0.05);
  }
}
