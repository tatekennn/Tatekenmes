import type { Moment } from './tukki-sky';

// 草原の音。音源ファイルを持たず、その場で合成する（読み込みを増やさないため）。
// 職場で開かれることも多いので、利用者が自分でオンにするまで鳴らさない。

export type Chime = 'greet' | 'kick' | 'goal' | 'acorn' | 'memory';

export interface TukkiSound {
  setEnabled(enabled: boolean): void;
  setMoment(moment: Moment): void;
  play(chime: Chime): void;
  dispose(): void;
}

const NOTES: Record<Chime, { notes: number[]; gap: number; length: number; level: number }> = {
  greet: { notes: [659, 880], gap: 0.11, length: 0.5, level: 0.11 },
  kick: { notes: [150], gap: 0, length: 0.16, level: 0.16 },
  goal: { notes: [523, 659, 784, 1047], gap: 0.12, length: 0.7, level: 0.11 },
  acorn: { notes: [988, 1319], gap: 0.07, length: 0.35, level: 0.08 },
  memory: { notes: [587, 740, 880], gap: 0.14, length: 0.9, level: 0.09 },
};

export function createSound(): TukkiSound {
  let context: AudioContext | null = null, master: GainNode | null = null, wind: GainNode | null = null;
  let enabled = false, moment: Moment = 'day', timer = 0;

  const start = () => {
    if (context) return;
    const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) return;
    context = new Audio();
    master = context.createGain(); master.gain.value = 0; master.connect(context.destination);
    // 風：ノイズを低く絞り、ゆっくり強弱をつける
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = context.createBufferSource(); noise.buffer = buffer; noise.loop = true;
    const filter = context.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
    wind = context.createGain(); wind.gain.value = 0.05;
    const sway = context.createOscillator(), depth = context.createGain(); sway.frequency.value = 0.09; depth.gain.value = 0.03;
    sway.connect(depth); depth.connect(wind.gain);
    noise.connect(filter); filter.connect(wind); wind.connect(master);
    noise.start(); sway.start();
  };

  const tone = (frequency: number, at: number, length: number, level: number, slideTo?: number, type: OscillatorType = 'sine') => {
    if (!context || !master) return;
    const oscillator = context.createOscillator(), gain = context.createGain();
    oscillator.type = type; oscillator.frequency.setValueAtTime(frequency, at);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, at + length);
    gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(level, at + 0.012); gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    oscillator.connect(gain); gain.connect(master);
    oscillator.start(at); oscillator.stop(at + length + 0.05);
  };

  // 昼は小鳥、夜は虫。間をあけて、ときどき鳴く
  const creature = () => {
    if (!context || !enabled) return;
    const now = context.currentTime;
    if (moment === 'night') {
      const pitch = 4100 + Math.random() * 500;
      for (let i = 0; i < 5 + Math.floor(Math.random() * 4); i++) tone(pitch, now + i * 0.085, 0.05, 0.022);
    } else {
      const base = 2300 + Math.random() * 1500, quiet = moment === 'evening' ? 0.6 : 1;
      for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) tone(base * (1 + Math.random() * 0.15), now + i * 0.14, 0.1, 0.035 * quiet, base * (1.25 + Math.random() * 0.3));
    }
    timer = window.setTimeout(creature, (moment === 'night' ? 900 : 1800) + Math.random() * 3800);
  };

  return {
    setEnabled(next) {
      enabled = next;
      if (next) start();
      if (!context || !master) return;
      if (next) void context.resume();
      master.gain.setTargetAtTime(next ? 1 : 0, context.currentTime, 0.25);
      window.clearTimeout(timer);
      if (next) timer = window.setTimeout(creature, 900);
    },
    setMoment(next) { moment = next; },
    play(chime) {
      if (!context || !enabled) return;
      const { notes, gap, length, level } = NOTES[chime], now = context.currentTime;
      if (chime === 'kick') tone(notes[0], now, length, level, 60, 'triangle');
      else notes.forEach((frequency, i) => tone(frequency, now + i * gap, length, level, undefined, 'triangle'));
    },
    dispose() {
      window.clearTimeout(timer);
      void context?.close();
      context = master = wind = null;
    },
  };
}
