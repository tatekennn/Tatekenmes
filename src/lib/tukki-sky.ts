// 草原の一日。time は 0..1（0 = 真夜中、0.25 = 6時、0.5 = 正午、0.75 = 18時）。
// three に依存させない（node のテストからそのまま読み込むため）。

export type Moment = 'morning' | 'day' | 'evening' | 'night';
export type RGB = [number, number, number];

/** 一日がひと回りする秒数。ひとつの時間帯を数分ずつ味わえる長さ */
export const DAY_SECONDS = 14 * 60;

export const MOMENTS: { id: Moment; label: string; icon: string; time: number }[] = [
  { id: 'morning', label: '朝', icon: '🌅', time: 0.3 },
  { id: 'day', label: '昼', icon: '☀️', time: 0.5 },
  { id: 'evening', label: '夕方', icon: '🌇', time: 0.735 },
  { id: 'night', label: '夜', icon: '🌙', time: 0.92 },
];

const hex = (value: string): RGB => [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255) as RGB;

interface Key {
  time: number;
  top: RGB; bottom: RGB;
  /** 出ているほう（太陽か月）の光 */
  light: RGB; lightPower: number;
  hemiSky: RGB; hemiGround: RGB; hemiPower: number;
  ambient: number;
}
const key = (time: number, top: string, bottom: string, light: string, lightPower: number, hemiSky: string, hemiGround: string, hemiPower: number, ambient: number): Key =>
  ({ time, top: hex(top), bottom: hex(bottom), light: hex(light), lightPower, hemiSky: hex(hemiSky), hemiGround: hex(hemiGround), hemiPower, ambient });

// 夜も仲間の顔が見える明るさを保つ（真っ暗にすると散歩ができない）
const NIGHT = ['#0b1638', '#27376c', '#b6c3ee', 0.7, '#9ba8da', '#2b4a4a', 0.78, 0.36] as const;
const KEYS: Key[] = [
  key(0, ...NIGHT),
  key(0.2, ...NIGHT),
  key(0.265, '#7fb2e2', '#ffd6b3', '#ffc79a', 1.0, '#ffe3cb', '#6c9552', 0.95, 0.32),
  key(0.36, '#72c6ee', '#e6f5dc', '#fff0d2', 1.5, '#fff8e4', '#6c9552', 1.15, 0.35),
  key(0.5, '#70c9ee', '#dff4db', '#fff4e0', 1.6, '#fff8e4', '#6c9552', 1.2, 0.35),
  key(0.65, '#72c4ea', '#e9f1d4', '#fff0d0', 1.55, '#fff6dc', '#6c9552', 1.18, 0.35),
  key(0.735, '#5d7fc4', '#ffb27a', '#ff9c5a', 1.2, '#ffd0ab', '#5f8450', 0.92, 0.3),
  key(0.79, '#27306b', '#b87a98', '#c4a2dc', 0.6, '#a9a3df', '#35504a', 0.76, 0.32),
  key(0.84, ...NIGHT),
  key(1, ...NIGHT),
];

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRGB = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const wrap = (time: number) => ((time % 1) + 1) % 1;

export function skyAt(rawTime: number) {
  const time = wrap(rawTime);
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].time <= time) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = smooth(a.time, b.time, time);
  return {
    top: mixRGB(a.top, b.top, t), bottom: mixRGB(a.bottom, b.bottom, t),
    light: mixRGB(a.light, b.light, t), lightPower: mix(a.lightPower, b.lightPower, t),
    hemiSky: mixRGB(a.hemiSky, b.hemiSky, t), hemiGround: mixRGB(a.hemiGround, b.hemiGround, t), hemiPower: mix(a.hemiPower, b.hemiPower, t),
    ambient: mix(a.ambient, b.ambient, t),
  };
}

const normalize = (x: number, y: number, z: number): RGB => { const length = Math.hypot(x, y, z) || 1; return [x / length, y / length, z / length]; };

// 太陽も月も北の空（-z、最初にカメラが向く側）を通す。夕やけや月を探さなくても目に入る。
/** 太陽の向き。東（+x）から昇って西へ沈む */
export function sunDirection(time: number): RGB {
  const angle = (wrap(time) - 0.25) * Math.PI * 2;
  return normalize(Math.cos(angle) * 0.62, Math.sin(angle) * 0.9 + 0.1, -0.7);
}
/** 月の向き。太陽の反対側を低めに通る（見上げれば画面に入る高さ） */
export function moonDirection(time: number): RGB {
  const angle = (wrap(time) + 0.25) * Math.PI * 2;
  return normalize(Math.cos(angle) * 0.62, Math.sin(angle) * 0.42 + 0.06, -0.78);
}

/** 星・月・ホタルの出具合（0 = 昼、1 = 夜） */
export function nightLevel(rawTime: number) {
  const time = wrap(rawTime);
  return time < 0.5 ? 1 - smooth(0.2, 0.26, time) : smooth(0.765, 0.83, time);
}
/** 窓と街灯の明るさ。星より少し早く灯り、朝は少し遅くまで残る */
export function lampLevel(rawTime: number) {
  const time = wrap(rawTime);
  return time < 0.5 ? 1 - smooth(0.23, 0.29, time) : smooth(0.715, 0.775, time);
}

export function momentOf(rawTime: number): Moment {
  const time = wrap(rawTime);
  if (time < 0.23 || time >= 0.79) return 'night';
  if (time < 0.4) return 'morning';
  if (time < 0.68) return 'day';
  return 'evening';
}
/** いまの時間帯の次（朝→昼→夕方→夜→朝） */
export function nextMoment(moment: Moment) {
  return MOMENTS[(MOMENTS.findIndex((m) => m.id === moment) + 1) % MOMENTS.length];
}

export interface DayClock { time: number; goal: number | null }
export function createClock(date: Date): DayClock {
  return { time: (date.getHours() * 60 + date.getMinutes()) / 1440, goal: null };
}
/** 時間は前にだけ進む。goal があるあいだは、そこまで早送りする */
export function advanceClock(clock: DayClock, seconds: number) {
  if (clock.goal === null) { clock.time = wrap(clock.time + seconds / DAY_SECONDS); return; }
  const remaining = wrap(clock.goal - clock.time), step = seconds * 0.12;
  if (remaining <= step) { clock.time = clock.goal; clock.goal = null; } else clock.time = wrap(clock.time + step);
}

/** 雪が降る季節（12〜2月） */
export function isSnowSeason(date: Date) { return [11, 0, 1].includes(date.getMonth()); }
/** サンタ帽をかぶる期間（12/1〜12/25） */
export function isSantaSeason(date: Date) { return date.getMonth() === 11 && date.getDate() <= 25; }

/** 描画ループが毎フレーム書き、景色の部品が読む共有の値 */
export const daylight = { time: 0.5, night: 0, lamp: 0 };
