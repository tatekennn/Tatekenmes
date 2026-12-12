// 覇気タウン v2 — types, facility catalog, balance constants.
// All names, text and numbers are original to this game.

export const W = 320;
export const H = 224;
export const DAY_SECONDS = 50; // real seconds per game day at 1x
export const DAYS_PER_MONTH = 6;
export const MONTHS_PER_YEAR = 8; // 2 months per season
export const POP_CAP = 40;
export const SAVE_KEY = 'haki-town-v2';
export const SAVE_KEY_V1 = 'haki-town-v1';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export const SEASON_LABEL: Record<Season, string> = {
  spring: '春', summer: '夏', autumn: '秋', winter: '冬',
};
export const SEASON_EVENT: Record<Season, string> = {
  spring: '花見シーズン', summer: '夏祭り', autumn: '紅葉狩り', winter: '雪まつり',
};

export type FacilityKind =
  | 'cafe' | 'shop' | 'park' | 'house' | 'office' | 'library' | 'sentou' | 'arcade';

export interface FacilityDef {
  kind: FacilityKind;
  name: string;
  icon: string; // thought/icon key drawn as pixels
  unlockRank: number;
  cost: [number, number, number]; // build, ->Lv2, ->Lv3
  price: [number, number, number]; // per visit
  capacity: [number, number, number];
  appeal: [number, number, number];
  upkeep: [number, number, number]; // per day
  staySec: number;
  satGain: number;
  publicUse: boolean; // visitors/residents visit for leisure
  staffJob: string | null;
  desc: string;
}

export const FACILITIES: Record<FacilityKind, FacilityDef> = {
  cafe: {
    kind: 'cafe', name: 'カフェ', icon: 'cup', unlockRank: 1,
    cost: [2200, 1500, 2600], price: [120, 160, 210], capacity: [3, 4, 6],
    appeal: [4, 6, 8], upkeep: [63, 99, 144], staySec: 7, satGain: 6,
    publicUse: true, staffJob: 'カフェ店員',
    desc: 'コーヒーと軽食のお店。公園が近いと人気アップ。',
  },
  shop: {
    kind: 'shop', name: 'まちの売店', icon: 'bag', unlockRank: 1,
    cost: [1900, 1300, 2200], price: [100, 135, 180], capacity: [3, 5, 7],
    appeal: [3, 5, 7], upkeep: [54, 90, 135], staySec: 5, satGain: 5,
    publicUse: true, staffJob: '売店員',
    desc: '日用品からお菓子まで。買い物袋を持って帰る人が増える。',
  },
  park: {
    kind: 'park', name: '公園', icon: 'tree', unlockRank: 1,
    cost: [1800, 1100, 1900], price: [0, 0, 0], capacity: [3, 5, 7],
    appeal: [4, 6, 9], upkeep: [36, 63, 99], staySec: 9, satGain: 6,
    publicUse: true, staffJob: '公園管理人',
    desc: 'ベンチでひと休み。来訪者も住民も集まる憩いの場。',
  },
  house: {
    kind: 'house', name: '家', icon: 'house', unlockRank: 1,
    cost: [1500, 1000, 1800], price: [0, 0, 0], capacity: [3, 5, 7],
    appeal: [1, 2, 3], upkeep: [27, 45, 72], staySec: 0, satGain: 4,
    publicUse: false, staffJob: null,
    desc: '住民の住まい。定員ぶんだけ人口が増やせる。',
  },
  office: {
    kind: 'office', name: '会社ビル', icon: 'coin', unlockRank: 1,
    cost: [3200, 2400, 3800], price: [0, 0, 0], capacity: [4, 6, 9],
    appeal: [2, 3, 4], upkeep: [117, 171, 252], staySec: 0, satGain: 2,
    publicUse: false, staffJob: '会社員',
    desc: '住民が働く場所。勤務した住民1人につき1日¥80の収入。',
  },
  library: {
    kind: 'library', name: '図書館', icon: 'book', unlockRank: 2,
    cost: [3000, 2000, 3300], price: [0, 0, 0], capacity: [4, 6, 8],
    appeal: [5, 7, 10], upkeep: [99, 144, 207], staySec: 8, satGain: 8,
    publicUse: true, staffJob: '図書館員',
    desc: '無料で満足度がぐっと上がる。公園が近いと人気アップ。',
  },
  sentou: {
    kind: 'sentou', name: '銭湯', icon: 'bath', unlockRank: 2,
    cost: [3800, 2600, 4200], price: [300, 360, 450], capacity: [3, 5, 7],
    appeal: [5, 8, 11], upkeep: [135, 198, 288], staySec: 8, satGain: 9,
    publicUse: true, staffJob: '銭湯の番台',
    desc: '夕方の高単価施設。近くの家の満足度も上がる。',
  },
  arcade: {
    kind: 'arcade', name: '遊技場', icon: 'note', unlockRank: 3,
    cost: [5600, 3800, 6000], price: [350, 440, 550], capacity: [4, 6, 9],
    appeal: [6, 9, 13], upkeep: [189, 270, 378], staySec: 7, satGain: 8,
    publicUse: true, staffJob: '遊技場スタッフ',
    desc: '来訪者向けの高単価施設。売店が近いと人気アップ。',
  },
};

export const FACILITY_ORDER: FacilityKind[] = [
  'cafe', 'shop', 'park', 'house', 'office', 'library', 'sentou', 'arcade',
];

// synergy: facility kind -> neighbor kinds that each boost appeal +1 (cap +2 total)
export const SYNERGY: Partial<Record<FacilityKind, FacilityKind[]>> = {
  cafe: ['park'],
  library: ['park'],
  house: ['park', 'sentou'],
  arcade: ['shop'],
};

export interface RankDef {
  rank: number;
  title: string;
  pop: number;
  reputation: number;
  extra: string;
  unlockText: string;
}

export const RANKS: RankDef[] = [
  { rank: 1, title: '小さな町', pop: 0, reputation: 0, extra: '', unlockText: 'カフェ・売店・公園・家・会社ビル、Lv2改築' },
  { rank: 2, title: 'にぎわいの町', pop: 6, reputation: 18, extra: '公園を1か所建てる', unlockText: '図書館・銭湯' },
  { rank: 3, title: '人気の町', pop: 12, reputation: 45, extra: '施設4種以上が営業中', unlockText: '遊技場、Lv3改築' },
  { rank: 4, title: '覇気あふれる町', pop: 24, reputation: 90, extra: 'Lv3施設を3か所', unlockText: '記念の装飾（広場に旗と金色の噴水）' },
];

// --- map layout: 4 cols x 3 rows of plots, plaza fixed at (1,1) ---
export const PLOT_W = 72;
export const PLOT_H = 66;
export const COL_X = [4, 82, 160, 238];
export const ROW_Y = [4, 78, 152];
export const PLAZA_INDEX = 5; // col1,row1
export const BUS_STOP = { x: 14, y: 150 }; // entrance at left edge street
export const FOUNTAIN = { x: 118, y: 116 }; // center of plaza plot

export interface Plot {
  index: number;
  col: number;
  row: number;
  x: number;
  y: number;
  kind: FacilityKind | null; // null = empty lot ('plaza' handled by index)
  level: number; // 1..3
  inside: number[]; // person ids currently inside
  queue: number[]; // person ids waiting
  reserved: number; // slots reserved for people walking from the queue
  usedToday: boolean;
  totalVisitors: number;
  totalSales: number;
}

export function plotDoor(p: Plot): { x: number; y: number } {
  return { x: p.x + PLOT_W / 2, y: p.y + PLOT_H + 3 };
}
export function plotFoot(p: Plot): { x: number; y: number; w: number; h: number } {
  return { x: p.x + 3, y: p.y + 40, w: PLOT_W - 6, h: 24 };
}

export type Dir = 'down' | 'up' | 'side';
export type PersonState =
  | 'idle' | 'walk' | 'toFacility' | 'queue' | 'inside' | 'toBench' | 'sit'
  | 'goHome' | 'sleep' | 'toWork' | 'work' | 'staff' | 'arrive' | 'leave';

export interface Person {
  id: number;
  visitor: boolean;
  name: string;
  job: string;
  x: number;
  y: number;
  tx: number;
  ty: number;
  state: PersonState;
  wait: number;
  speed: number;
  dir: Dir;
  flip: boolean;
  animT: number;
  moving: boolean;
  // appearance
  hair: number;
  skin: number;
  clothes: number;
  pants: number;
  style: number;
  // resident stats
  level: number;
  exp: number;
  satisfaction: number;
  energy: number; // 覇気 0..100
  homePlot: number;
  workPlot: number; // -1 none
  // daily
  budget: number;
  paidVisitsToday: number;
  visitsToday: number;
  gaveUpToday: boolean;
  workedToday: boolean;
  // current activity
  targetPlot: number;
  insideTimer: number;
  bubble: string;
  bubbleIcon: string;
  bubbleT: number;
  boostT: number;
  cheerCooldown: number;
  bagT: number;
  stuckT: number;
  lastX: number;
  lastY: number;
  benchX: number;
  benchY: number;
  lastKind: string;
  reservedPlot: number;
  paidPrice: number;
  path: { x: number; y: number }[];
  pathIdx: number;
}

export interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number; color: string; size: number;
  kind: 'spark' | 'heart' | 'petal' | 'leaf' | 'snow' | 'confetti' | 'firework' | 'steam';
  rot: number;
}

export interface FloatText {
  x: number; y: number; text: string; color: string; life: number; maxLife: number;
}

export interface Ledger {
  sales: number;
  work: number;
  subsidy: number;
  build: number;
  upkeep: number;
}

export interface Settlement {
  year: number;
  month: number;
  income: number;
  expense: number;
  sales: number;
  work: number;
  subsidy: number;
  build: number;
  upkeep: number;
  moneyStart: number;
  moneyEnd: number;
  popStart: number;
  popEnd: number;
  repStart: number;
  repEnd: number;
}

export interface GameState {
  money: number;
  reputation: number;
  rank: number;
  year: number;
  month: number; // 1..8
  day: number; // 1..6
  dayT: number; // 0..1
  plots: Plot[];
  people: Person[];
  particles: Particle[];
  floats: FloatText[];
  clouds: { x: number; y: number; s: number; v: number }[];
  hakiPoints: number;
  cheersToday: number;
  paidVisitToday: boolean;
  visitorsPlanned: number;
  visitorsSpawned: number;
  satisfiedVisitorsToday: number;
  kindsUsedToday: Set<FacilityKind>;
  ledger: Ledger;
  monthStartMoney: number;
  monthStartPop: number;
  monthStartRep: number;
  news: string[];
  nextId: number;
  totalVisitors: number;
  totalSales: number;
  eventAnnouncedFor: string;
  migrated: boolean;
  dirty: boolean;
  time: number; // total sim seconds
}

export function seasonOf(month: number): Season {
  if (month <= 2) return 'spring';
  if (month <= 4) return 'summer';
  if (month <= 6) return 'autumn';
  return 'winter';
}
export function seasonDay(month: number, day: number): number {
  return ((month - 1) % 2) * DAYS_PER_MONTH + day; // 1..12
}
export function isEventDay(month: number, day: number): boolean {
  const sd = seasonDay(month, day);
  return sd === 7 || sd === 8;
}

export const NAMES = [
  'ゆうた', 'さくら', 'けん', 'みお', 'はる', 'そら', 'りん', 'だいち', 'ゆき', 'かえで',
  'あおい', 'れん', 'ひな', 'そうた', 'めい', 'かい', 'つむぎ', 'りく', 'のあ', 'いつき',
  'すず', 'はると', 'あかり', 'ゆうき', 'ことね', 'しゅん', 'まな', 'たいよう', 'ふうか', 'げんき',
  'あすか', 'しおり', 'たける', 'なな', 'ひろ', 'まどか', 'よしき', 'るい', 'わかな', 'こうき',
];

export const FREE_JOBS = ['学生', 'フリーター', '主婦', '主夫', '画家', '農家', '配達員', '先生'];

export const PHRASES = [
  '今日もやるぞ', '覇気みなぎってきた', 'コーヒー飲みたい', 'いい天気だなあ',
  '仕事がはかどる', '散歩って最高', 'おなかすいた', '新しいお店、気になる',
  '噴水きれい', '今日も一歩前進', 'がんばるぞー', '昼寝したい…',
  'この町、好きだな', '花が咲いてる', 'やる気スイッチ入った', 'あと少しで終わる',
  '空が広いなあ', '深呼吸しよう', '本でも読むか', '風が気持ちいい',
  '今日の自分、いい感じ', 'コツコツいこう', 'お茶にしよう', '夕日が楽しみ',
];
export const THANKS = ['ありがとう！', '覇気もらった！', 'やる気出た！', 'うれしい！'];
export const VISITOR_PHRASES = [
  'いい町だなあ', 'また来たい', 'おみやげ買おう', '写真撮りたい',
  '空気がおいしい', 'のんびりできる', '人気の理由が分かる', '次は友達と来よう',
];

export const NEWS_FLAVOR = [
  '今日も町の噴水は元気よく水を吹き上げています',
  'バス停では朝から行列ができています',
  '町の猫が広場で昼寝をしています',
  '地元の野菜が売店に並びました',
  '夕方の空がきれいだと評判です',
  '町内会で花壇の手入れが行われました',
  '自転車で町を巡る人が増えています',
  '今日のラッキースポットは噴水広場です',
];

export function yen(n: number): string {
  return `¥${Math.round(n).toLocaleString('ja-JP')}`;
}
