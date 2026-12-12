// 覇気タウン rendering — all pixel art generated from code. No external assets.
import {
  FacilityKind, GameState, Person, Plot, Season, W, H,
  PLOT_W, PLOT_H, PLAZA_INDEX, FOUNTAIN, BUS_STOP,
  seasonOf, isEventDay,
} from './catalog';

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function ellipse(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, c: string) {
  g.fillStyle = c;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}

// ---------- palettes ----------
export const HAIR: [string, string][] = [
  ['#2b2320', '#171210'], ['#6b4423', '#4a2d15'], ['#e8c15a', '#c2942f'],
  ['#b5502a', '#86381b'], ['#f2a7c3', '#d1769b'], ['#4a6fd4', '#324e9c'],
  ['#cfcfcf', '#a3a3a3'], ['#4f9e57', '#356b3b'],
];
export const SKIN: [string, string][] = [
  ['#ffe0bd', '#f0c28c'], ['#f7cfa5', '#dfa771'], ['#e0ac7e', '#c18452'],
  ['#b97a4e', '#8f552c'], ['#8a5a36', '#68401f'],
];
export const CLOTHES: [string, string][] = [
  ['#e04b3a', '#b23324'], ['#3a7bd5', '#28599c'], ['#43a95c', '#2f7a40'],
  ['#f2b83b', '#cc9220'], ['#8b5cc7', '#653f96'], ['#2bb3a3', '#1d8276'],
  ['#f07f3c', '#c25e24'], ['#ef7fae', '#c75884'], ['#f5f2ea', '#cfc8b8'],
  ['#33415e', '#232e44'], ['#7a4a2b', '#5a3520'], ['#59b7d9', '#3a8cad'],
  ['#d94f70', '#b23754'], ['#6b8e4e', '#4f6b38'], ['#4a4a55', '#33333c'],
  ['#e8e3d5', '#b8b09a'],
];
export const PANTS = ['#3c4a63', '#5a4632', '#44484f', '#6b7a5e', '#7a3b4f', '#2e5e6b'];
export const HAIR_STYLES = 8;

// ---------- person sprites (12x16, palette swapped) ----------
type Dir = 'down' | 'up' | 'side';
const HEAD: Record<Dir, string[]> = {
  down: [
    '....OOOO....', '...OHHHHO...', '..OHHHHHHO..', '..OHSSSSHO..',
    '..OSESSESO..', '..ORSSSRSO..', '...OSSSSO...',
  ],
  up: [
    '....OOOO....', '...OHHHHO...', '..OHHHHHHO..', '..OHHHHHHO..',
    '..OHHhhHHO..', '..OHHHHHHO..', '...OHHHHO...',
  ],
  side: [
    '....OOOO....', '...OHHHHO...', '..OHHHHHHO..', '..OHHHSSSO..',
    '..OHHSSSEO..', '..OHHSSRSO..', '...OHSSSO...',
  ],
};
const TORSO = ['..OCCCCCCO..', '.OSCCCCCCSO.', '.SOCCCCCCOS.'];
const TORSO_SIDE = ['..OCCCCCCO..', '...OCCCCSO..', '...OCCCCO...'];
const LEGS: string[][] = [
  ['...OPPPPO...', '...OPP.PO...', '...OP..PO...', '...OB..BO...', '..OBB..BBO..', '............'],
  ['...OPPPPO...', '..OPP.PPO...', '..OP...PO...', '..OB....B...', '.OBB...BBO..', '............'],
  ['...OPPPPO...', '...OPP.PPO..', '...OP...PO..', '....B...BO..', '..OBB...BBO.', '............'],
];
const STYLE_OVERLAY: Record<number, Record<Dir, [number, number, string][]>> = {
  0: { down: [], up: [], side: [] },
  1: { // long
    down: [[1, 4, 'H'], [1, 5, 'H'], [1, 6, 'H'], [1, 7, 'h'], [10, 4, 'H'], [10, 5, 'H'], [10, 6, 'H'], [10, 7, 'h']],
    up: [[1, 4, 'H'], [1, 5, 'H'], [1, 6, 'H'], [1, 7, 'H'], [1, 8, 'h'], [10, 4, 'H'], [10, 5, 'H'], [10, 6, 'H'], [10, 7, 'H'], [10, 8, 'h']],
    side: [[1, 4, 'H'], [1, 5, 'H'], [1, 6, 'H'], [1, 7, 'H'], [1, 8, 'h'], [2, 8, 'h']],
  },
  2: { // bun
    down: [[5, 0, 'H'], [6, 0, 'H'], [5, -1, 'O'], [6, -1, 'O']],
    up: [[5, 0, 'H'], [6, 0, 'H'], [5, -1, 'O'], [6, -1, 'O']],
    side: [[4, 0, 'H'], [5, 0, 'H'], [4, -1, 'O'], [5, -1, 'O']],
  },
  3: { // cap
    down: [[3, 1, 'C'], [4, 1, 'C'], [5, 1, 'C'], [6, 1, 'C'], [7, 1, 'C'], [8, 1, 'C'], [2, 2, 'c'], [3, 2, 'C'], [4, 2, 'C'], [5, 2, 'C'], [6, 2, 'C'], [7, 2, 'C'], [8, 2, 'C'], [9, 2, 'c']],
    up: [[3, 1, 'C'], [4, 1, 'C'], [5, 1, 'C'], [6, 1, 'C'], [7, 1, 'C'], [8, 1, 'C'], [2, 2, 'c'], [3, 2, 'C'], [4, 2, 'C'], [5, 2, 'C'], [6, 2, 'C'], [7, 2, 'C'], [8, 2, 'C'], [9, 2, 'c']],
    side: [[3, 1, 'C'], [4, 1, 'C'], [5, 1, 'C'], [6, 1, 'C'], [7, 1, 'C'], [8, 1, 'C'], [8, 2, 'C'], [9, 2, 'C'], [10, 2, 'c']],
  },
  4: { // twin tails
    down: [[0, 3, 'H'], [0, 4, 'H'], [0, 5, 'H'], [0, 6, 'h'], [11, 3, 'H'], [11, 4, 'H'], [11, 5, 'H'], [11, 6, 'h'], [1, 2, 'R'], [10, 2, 'R']],
    up: [[0, 3, 'H'], [0, 4, 'H'], [0, 5, 'H'], [0, 6, 'h'], [11, 3, 'H'], [11, 4, 'H'], [11, 5, 'H'], [11, 6, 'h'], [1, 2, 'R'], [10, 2, 'R']],
    side: [[0, 3, 'H'], [0, 4, 'H'], [0, 5, 'H'], [0, 6, 'h'], [1, 2, 'R']],
  },
  5: { // spiky
    down: [[3, 0, 'H'], [5, -1, 'H'], [7, 0, 'H'], [4, 0, 'O'], [6, 0, 'O'], [8, 0, 'O']],
    up: [[3, 0, 'H'], [5, -1, 'H'], [7, 0, 'H'], [4, 0, 'O'], [6, 0, 'O'], [8, 0, 'O']],
    side: [[3, 0, 'H'], [5, -1, 'H'], [7, 0, 'H'], [4, 0, 'O'], [6, 0, 'O']],
  },
  6: { // bob
    down: [[1, 3, 'H'], [1, 4, 'H'], [1, 5, 'h'], [10, 3, 'H'], [10, 4, 'H'], [10, 5, 'h'], [3, 3, 'H'], [4, 3, 'H'], [5, 3, 'H'], [6, 3, 'H'], [7, 3, 'H'], [8, 3, 'H']],
    up: [[1, 3, 'H'], [1, 4, 'H'], [1, 5, 'H'], [1, 6, 'h'], [10, 3, 'H'], [10, 4, 'H'], [10, 5, 'H'], [10, 6, 'h']],
    side: [[1, 3, 'H'], [1, 4, 'H'], [1, 5, 'h'], [2, 5, 'h']],
  },
  7: { // headband
    down: [[2, 2, 'C'], [3, 2, 'C'], [4, 2, 'C'], [5, 2, 'C'], [6, 2, 'C'], [7, 2, 'C'], [8, 2, 'C'], [9, 2, 'C'], [10, 3, 'c'], [10, 4, 'c']],
    up: [[2, 2, 'C'], [3, 2, 'C'], [4, 2, 'C'], [5, 2, 'C'], [6, 2, 'C'], [7, 2, 'C'], [8, 2, 'C'], [9, 2, 'C']],
    side: [[2, 2, 'C'], [3, 2, 'C'], [4, 2, 'C'], [5, 2, 'C'], [6, 2, 'C'], [7, 2, 'C'], [8, 2, 'C'], [9, 2, 'C'], [1, 3, 'c'], [1, 4, 'c']],
  },
};

const spriteCache = new Map<string, HTMLCanvasElement>();
function personSprite(p: Person, dir: Dir, frame: number): HTMLCanvasElement {
  const key = `${p.hair}-${p.skin}-${p.clothes}-${p.pants}-${p.style}-${dir}-${frame}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = 12;
  cv.height = 18;
  const g = cv.getContext('2d')!;
  const pal: Record<string, string> = {
    O: '#3a2a20', H: HAIR[p.hair][0], h: HAIR[p.hair][1],
    S: SKIN[p.skin][0], s: SKIN[p.skin][1], E: '#2b2320', R: '#f2a0a0',
    C: CLOTHES[p.clothes][0], c: CLOTHES[p.clothes][1],
    P: PANTS[p.pants], B: '#4a3428',
  };
  const rows = [...HEAD[dir], ...(dir === 'side' ? TORSO_SIDE : TORSO), ...LEGS[frame]];
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < 12; x++) {
      const t = rows[y][x];
      if (t === '.' || !pal[t]) continue;
      g.fillStyle = pal[t];
      g.fillRect(x, y + 2, 1, 1);
    }
  }
  for (const [x, y, t] of STYLE_OVERLAY[p.style][dir]) {
    if (!pal[t]) continue;
    g.fillStyle = pal[t];
    g.fillRect(x, y + 2, 1, 1);
  }
  spriteCache.set(key, cv);
  return cv;
}

// ---------- pixel icons (9x9) ----------
const ICONS: Record<string, { map: string[]; pal: Record<string, string> }> = {
  heart: {
    map: ['.XX...XX.', 'XRRX.XRRX', 'XRRRRRRRX', 'XRRWRRRRX', '.XRRRRRX.', '..XRRRX..', '...XRX...', '....X....', '.........'],
    pal: { X: '#8a2432', R: '#f2506e', W: '#ffd3dc' },
  },
  note: {
    map: ['....XXXX.', '....X..XX', '....X...X', '....X....', '....X....', '.XXX.....', 'XXXXX....', '.XXX.....', '.........'],
    pal: { X: '#4a3b8c' },
  },
  cup: {
    map: ['..S...S..', '...S.S...', '.XXXXXXX.', '.XWWWWWX.', '.XBBBBXHX', '.XBBBBX.X', '..XXXXX..', '.XXXXXXX.', '.........'],
    pal: { X: '#6b4630', W: '#ffffff', B: '#8a5a36', H: '#6b4630', S: '#b8c4cc' },
  },
  bag: {
    map: ['...XXX...', '..X...X..', '.XXXXXXX.', '.XWWWWWX.', '.XWXXXWX.', '.XWWWWWX.', '.XWWWWWX.', '..XXXXX..', '.........'],
    pal: { X: '#8a5a2b', W: '#f2d492' },
  },
  tree: {
    map: ['....X....', '...XXX...', '..XXXXX..', '.XXXXXXX.', 'XXXXXXXXX', '..XXXXX..', '....T....', '....T....', '...TTT...'],
    pal: { X: '#3f7d33', T: '#7a4a2b' },
  },
  house: {
    map: ['....X....', '...XXX...', '..XXXXX..', '.XXXXXXX.', 'XXXXXXXXX', '.XWWWWWX.', '.XWXDXWX.', '.XWWWWWX.', '.XXXXXXX.'],
    pal: { X: '#b5563c', W: '#f6e7ce', D: '#7a4a2b' },
  },
  coin: {
    map: ['..XXXXX..', '.XYYYYYX.', 'XYWWWWYYX', 'XYWYYYWYX', 'XYYYYYYYX', 'XYWYYYWYX', 'XYYYYYYYX', '.XYYYYYX.', '..XXXXX..'],
    pal: { X: '#a8741a', Y: '#ffd94d', W: '#fff3b0' },
  },
  book: {
    map: ['.XXX.XXX.', 'XWWWXWWWX', 'XWLWXWLWX', 'XWWWXWWWX', 'XWLWXWLWX', 'XWWWXWWWX', '.XXX.XXX.', '.........', '.........'],
    pal: { X: '#5e7a52', W: '#fff6e8', L: '#b8a888' },
  },
  bath: {
    map: ['.S..S..S.', '..S..S...', '.XXXXXXX.', 'XWWWWWWWX', 'XWBBBBBWX', '.XBBBBBX.', '..XXXXX..', '.T.....T.', '.........'],
    pal: { X: '#3f6b8c', W: '#e8f4fa', B: '#7ec8e8', S: '#cfe8f5', T: '#6b4630' },
  },
  sparkle: {
    map: ['....X....', '....X....', '..X.X.X..', '...XXX...', 'XXXXXXXXX', '...XXX...', '..X.X.X..', '....X....', '....X....'],
    pal: { X: '#f2b83b' },
  },
  sleep: {
    map: ['.XXXX....', '....X....', '...X.....', '..X......', '.XXXX....', '.....XXX.', '.......X.', '......X..', '.....XXX.'],
    pal: { X: '#4a6fd4' },
  },
  food: {
    map: ['....X....', '...XWX...', '..XWWWX..', '.XWWWWWX.', 'XWWNNNWWX', 'XWWNNNWWX', '.XXXXXXX.', '.........', '.........'],
    pal: { X: '#3a4a3a', W: '#ffffff', N: '#2e4038' },
  },
  star: {
    map: ['....X....', '...XXX...', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '.XX.X.XX.', 'XX.....XX', '.........', '.........'],
    pal: { X: '#f2b83b' },
  },
};

const iconCache = new Map<string, HTMLCanvasElement>();
function iconSprite(name: string): HTMLCanvasElement {
  const hit = iconCache.get(name);
  if (hit) return hit;
  const def = ICONS[name] ?? ICONS.sparkle;
  const cv = document.createElement('canvas');
  cv.width = 9;
  cv.height = 9;
  const g = cv.getContext('2d')!;
  def.map.forEach((row, y) => {
    for (let x = 0; x < 9; x++) {
      const c = def.pal[row[x]];
      if (c) {
        g.fillStyle = c;
        g.fillRect(x, y, 1, 1);
      }
    }
  });
  iconCache.set(name, cv);
  return cv;
}

// ---------- seasonal palettes ----------
interface SeasonPal {
  grassA: string; grassB: string; park: string;
  treeDark: string; treeMid: string; treeLight: string; treeHi: string;
  flower: string[];
}
const SEASON_PAL: Record<Season, SeasonPal> = {
  spring: {
    grassA: '#82c95e', grassB: '#78bf56', park: '#72b84f',
    treeDark: '#4e8f4a', treeMid: '#f2a7c3', treeLight: '#f7c3d4', treeHi: '#fde3ec',
    flower: ['#f28bb4', '#f7d154', '#ffffff', '#f28b6d', '#b48ce8'],
  },
  summer: {
    grassA: '#6fbc4e', grassB: '#65b046', park: '#5da63f',
    treeDark: '#2f6b2a', treeMid: '#3f7d33', treeLight: '#4e9640', treeHi: '#74c25e',
    flower: ['#f7d154', '#f28b6d', '#ffffff', '#e04b3a'],
  },
  autumn: {
    grassA: '#a8b45a', grassB: '#9ca852', park: '#93a04a',
    treeDark: '#a8542a', treeMid: '#c96a2e', treeLight: '#e08a3c', treeHi: '#f2b83b',
    flower: ['#e08a3c', '#c96a2e', '#f2d492'],
  },
  winter: {
    grassA: '#eef3f7', grassB: '#e2ebf2', park: '#e8eff5',
    treeDark: '#5e7a72', treeMid: '#7a9a8e', treeLight: '#a8c4b8', treeHi: '#ffffff',
    flower: ['#ffffff', '#cfe8f5'],
  },
};

function drawTreeShape(g: CanvasRenderingContext2D, x: number, y: number, s: number, season: Season, variant: number) {
  const pal = SEASON_PAL[season];
  const w = Math.round(22 * s);
  const h = Math.round(26 * s);
  rr(g, x - 2, y - 6, 4, 6, '#7a4a2b');
  rr(g, x - 2, y - 6, 1, 6, '#5e3820');
  const cy = y - 6 - h / 2;
  if (season === 'winter' && variant % 2 === 0) {
    // pine with snow
    for (let i = 0; i < 4; i++) {
      const tw = w - i * 4;
      const ty = y - 6 - i * 6;
      g.fillStyle = '#2f5e4a';
      g.beginPath();
      g.moveTo(x - tw / 2, ty);
      g.lineTo(x + tw / 2, ty);
      g.lineTo(x, ty - 9);
      g.fill();
      rr(g, x - tw / 4, ty - 4, tw / 2, 2, '#ffffff');
    }
    return;
  }
  const pink = season === 'spring' && variant % 2 === 0;
  const dark = pink ? '#c97a9c' : pal.treeDark;
  const mid = pink ? pal.treeMid : pal.treeMid;
  const light = pink ? pal.treeLight : pal.treeLight;
  const hi = pink ? pal.treeHi : pal.treeHi;
  ellipse(g, x, cy, w / 2, h / 2, dark);
  ellipse(g, x - w * 0.22, cy - h * 0.14, w * 0.33, h * 0.33, mid);
  ellipse(g, x + w * 0.2, cy - h * 0.2, w * 0.28, h * 0.28, light);
  ellipse(g, x - w * 0.28, cy - h * 0.3, w * 0.15, h * 0.15, hi);
  if (season === 'summer') {
    rr(g, x - 5, cy + 2, 2, 2, '#e04b3a');
    rr(g, x + 4, cy - 3, 2, 2, '#e04b3a');
  }
  if (season === 'winter') {
    ellipse(g, x, cy - h * 0.32, w * 0.3, h * 0.12, '#ffffff');
  }
}

// fixed decorative trees in gaps / plaza corners (x, y=base, scale, variant)
const TREES: [number, number, number, number][] = [
  [79, 74, 0.8, 0], [157, 74, 0.85, 1], [235, 74, 0.8, 2],
  [79, 148, 0.85, 1], [235, 148, 0.8, 0],
  [90, 96, 0.9, 0], [146, 96, 0.9, 1], [90, 142, 0.85, 2], [146, 142, 0.85, 0],
  [8, 220, 0.8, 1], [312, 220, 0.8, 0], [157, 148, 0.75, 2],
];
const LAMPS: [number, number][] = [
  [80, 76], [158, 76], [236, 76], [80, 150], [236, 150], [158, 150], [40, 220], [280, 220],
];

// ---------- ground ----------
function drawGround(state: GameState, season: Season): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  const pal = SEASON_PAL[season];
  const rnd = seeded(20261212);
  for (let y = 0; y < H; y += 8) {
    for (let x = 0; x < W; x += 8) {
      rr(g, x, y, 8, 8, ((x + y) / 8) % 2 === 0 ? pal.grassA : pal.grassB);
    }
  }
  for (let i = 0; i < 110; i++) {
    const x = Math.floor(rnd() * W);
    const y = Math.floor(rnd() * H);
    rr(g, x, y, 2, 1, season === 'winter' ? '#ffffff' : pal.park);
  }
  // streets (warm pavement) with curbs
  const street = (x: number, y: number, w: number, h: number) => {
    rr(g, x, y, w, h, season === 'winter' ? '#d8dee4' : '#e6d29b');
    rr(g, x, y, w, 1, season === 'winter' ? '#bcc6cf' : '#d3ba7e');
    rr(g, x, y + h - 1, w, 1, season === 'winter' ? '#bcc6cf' : '#d3ba7e');
    for (let i = 0; i < (w * h) / 110; i++) {
      rr(g, x + Math.floor(rnd() * w), y + 1 + Math.floor(rnd() * (h - 2)), 2, 1,
        season === 'winter' ? '#c9d3dc' : '#dcc488');
    }
  };
  street(0, 70, W, 8);
  street(0, 144, W, 8);
  street(152, 0, 10, H); // center avenue
  street(0, 216, W, 8);
  // crosswalks
  const crosswalk = (x: number, y: number) => {
    for (let i = 0; i < 4; i++) rr(g, x, y + i * 2, 10, 1, '#fff6e8');
  };
  crosswalk(152, 70);
  crosswalk(152, 144);
  crosswalk(152, 216);
  // plaza paving
  const plaza = state.plots[PLAZA_INDEX];
  rr(g, plaza.x, plaza.y, PLOT_W, PLOT_H, season === 'winter' ? '#e3e9ee' : '#e8dcc4');
  g.strokeStyle = season === 'winter' ? '#c4cfd8' : '#cbb98f';
  g.lineWidth = 1;
  for (let r = 12; r <= 34; r += 11) {
    g.beginPath();
    g.ellipse(FOUNTAIN.x, FOUNTAIN.y + 4, r, r * 0.62, 0, 0, Math.PI * 2);
    g.stroke();
  }
  // empty lots: dirt + grass tufts
  for (const p of state.plots) {
    if (p.index === PLAZA_INDEX || p.kind) continue;
    rr(g, p.x + 2, p.y + 34, PLOT_W - 4, PLOT_H - 36, season === 'winter' ? '#e8edf1' : '#c9a876');
    const r2 = seeded(1000 + p.index * 77);
    for (let i = 0; i < 36; i++) {
      rr(g, p.x + 3 + Math.floor(r2() * (PLOT_W - 6)), p.y + 36 + Math.floor(r2() * (PLOT_H - 40)), 2, 1,
        season === 'winter' ? '#ffffff' : '#b8945f');
    }
    for (let i = 0; i < 10; i++) {
      const gx = p.x + 4 + Math.floor(r2() * (PLOT_W - 8));
      const gy = p.y + 6 + Math.floor(r2() * 26);
      rr(g, gx, gy, 1, 3, pal.park);
      rr(g, gx + 2, gy + 1, 1, 2, pal.park);
    }
  }
  // flowers
  for (let i = 0; i < 60; i++) {
    const x = 4 + Math.floor(rnd() * (W - 8));
    const y = 4 + Math.floor(rnd() * (H - 8));
    if ((y > 68 && y < 80) || (y > 142 && y < 154) || y > 214) continue;
    if (x > 150 && x < 164) continue;
    rr(g, x, y, 2, 2, pal.flower[Math.floor(rnd() * pal.flower.length)]);
    if (season !== 'winter') rr(g, x, y + 2, 1, 2, '#4e8f3a');
  }
  // bus stop: sign + bench at left entrance
  rr(g, BUS_STOP.x - 8, BUS_STOP.y - 16, 2, 16, '#6b7a86');
  rr(g, BUS_STOP.x - 13, BUS_STOP.y - 24, 12, 9, '#3a7bd5');
  rr(g, BUS_STOP.x - 12, BUS_STOP.y - 23, 10, 7, '#eaf3fd');
  rr(g, BUS_STOP.x - 10, BUS_STOP.y - 21, 6, 3, '#3a7bd5');
  rr(g, BUS_STOP.x - 11, BUS_STOP.y - 17, 2, 2, '#33415e');
  rr(g, BUS_STOP.x - 6, BUS_STOP.y - 17, 2, 2, '#33415e');
  drawBench(g, BUS_STOP.x + 16, BUS_STOP.y + 2);
  return cv;
}

function drawBench(g: CanvasRenderingContext2D, x: number, y: number) {
  rr(g, x - 9, y - 6, 18, 2, '#a8744a');
  rr(g, x - 9, y - 3, 18, 2, '#8a5a36');
  rr(g, x - 8, y - 1, 2, 3, '#5e4632');
  rr(g, x + 6, y - 1, 2, 3, '#5e4632');
}

// ---------- buildings ----------
function windowsRow(
  g: CanvasRenderingContext2D, x: number, y: number, cols: number, rows: number,
  dx: number, dy: number, night: boolean, warm = '#ffe9b0',
) {
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = x + c * dx;
      const wy = y + r * dy;
      rr(g, wx, wy, 7, 8, '#4a3b30');
      rr(g, wx + 1, wy + 1, 5, 6, night ? warm : '#bfe3f2');
      if (!night) rr(g, wx + 1, wy + 1, 2, 2, '#ffffff');
    }
  }
}

function pitchedRoof(g: CanvasRenderingContext2D, w: number, topY: number, c1: string, c2: string, snow: boolean) {
  for (let i = 0; i < 9; i++) {
    rr(g, 1 + i * 3.4, topY + 16 - i * 2, w - 2 - i * 6.8, 2, i % 2 ? c2 : c1);
  }
  if (snow) {
    for (let i = 5; i < 9; i++) {
      rr(g, 1 + i * 3.4, topY + 15 - i * 2, w - 2 - i * 6.8, 1, '#ffffff');
    }
  }
}

function signBoard(g: CanvasRenderingContext2D, cx: number, y: number, icon: string, level: number, bg: string) {
  const w = level >= 2 ? 22 : 16;
  const h = level >= 2 ? 13 : 11;
  rr(g, cx - w / 2 - 1, y - 1, w + 2, h + 2, '#4a3428');
  rr(g, cx - w / 2, y, w, h, bg);
  g.drawImage(iconSprite(icon), cx - 4, y + Math.floor((h - 9) / 2));
  if (level >= 3) {
    rr(g, cx - w / 2 - 3, y + 2, 2, 2, '#ffd94d');
    rr(g, cx + w / 2 + 1, y + 2, 2, 2, '#ffd94d');
    rr(g, cx - w / 2 - 3, y + h - 4, 2, 2, '#ffd94d');
    rr(g, cx + w / 2 + 1, y + h - 4, 2, 2, '#ffd94d');
  }
}

function levelDecor(g: CanvasRenderingContext2D, w: number, h: number, level: number, night: boolean) {
  if (level >= 2) {
    // flag bunting across the front
    const cols = ['#e04b3a', '#f2b83b', '#43a95c', '#3a7bd5', '#ef7fae'];
    for (let x = 6; x < w - 8; x += 6) {
      const sag = Math.sin((x / w) * Math.PI) * 3;
      rr(g, x, 34 + sag, 4, 4, cols[Math.floor(x / 6) % cols.length]);
    }
  }
  if (level >= 3) {
    // string lights along the eaves
    for (let x = 4; x < w - 4; x += 5) {
      rr(g, x, 30, 2, 2, night ? '#ffe98a' : '#f2d492');
    }
    // flower boxes by the door
    rr(g, w / 2 - 16, h - 6, 9, 4, '#7a4a2b');
    rr(g, w / 2 + 7, h - 6, 9, 4, '#7a4a2b');
    rr(g, w / 2 - 15, h - 8, 2, 2, '#f28bb4');
    rr(g, w / 2 - 11, h - 8, 2, 2, '#f7d154');
    rr(g, w / 2 + 8, h - 8, 2, 2, '#f28b6d');
    rr(g, w / 2 + 12, h - 8, 2, 2, '#ffffff');
  }
}

const HOUSE_WALLS = ['#f6e7ce', '#e3ecf5', '#f9e2e0', '#e6f2df'];
const HOUSE_ROOFS: [string, string][] = [
  ['#c96a4a', '#b5563c'], ['#5e7a9c', '#4c688a'], ['#8b5cc7', '#7148a8'], ['#4e8f6b', '#3d7355'],
];

function drawBuildingArt(
  kind: FacilityKind, level: number, season: Season, night: boolean, variant: number,
): HTMLCanvasElement {
  const w = PLOT_W;
  const h = PLOT_H;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h + 6;
  const g = cv.getContext('2d')!;
  const snow = season === 'winter';
  // shadow
  ellipse(g, w / 2, h + 2, w / 2 - 4, 5, 'rgba(0,0,0,0.16)');

  if (kind === 'park') {
    const pal = SEASON_PAL[season];
    rr(g, 1, 26, w - 2, h - 26, pal.park);
    // crossing paths
    rr(g, w / 2 - 5, 26, 10, h - 26, season === 'winter' ? '#d8dee4' : '#e6d29b');
    rr(g, 1, 46, w - 2, 8, season === 'winter' ? '#d8dee4' : '#e6d29b');
    drawTreeShape(g, 14, 44, 1.05, season, variant);
    drawTreeShape(g, w - 14, 42, 0.95, season, variant + 1);
    if (level >= 2) drawTreeShape(g, w - 12, h - 2, 0.8, season, variant + 2);
    if (level >= 3) {
      // small pond
      ellipse(g, 16, h - 8, 11, 5, '#7ec8e8');
      ellipse(g, 13, h - 9, 5, 2, '#a8dcf5');
    }
    const benches = parkBenches(level);
    for (const [bx, by] of benches) drawBench(g, bx, by);
    // flower beds
    const rnd = seeded(500 + variant * 31);
    for (let i = 0; i < 14 + level * 6; i++) {
      const fx = 4 + Math.floor(rnd() * (w - 8));
      const fy = 30 + Math.floor(rnd() * (h - 36));
      if (Math.abs(fx - w / 2) < 7) continue;
      rr(g, fx, fy, 2, 2, pal.flower[Math.floor(rnd() * pal.flower.length)]);
    }
    signBoard(g, w / 2, 16, 'tree', level, '#eaf5e2');
    rr(g, w / 2 - 1, 28, 2, 8, '#7a4a2b');
    return cv;
  }

  const doorX = w / 2 - 6;
  const doorY = h - 17;
  const drawDoor = (c: string, glass: string) => {
    rr(g, doorX - 1, doorY - 1, 14, 18, '#4a3428');
    rr(g, doorX, doorY, 12, 17, c);
    rr(g, doorX + 2, doorY + 2, 8, 7, night ? '#ffe9b0' : glass);
    rr(g, doorX + 9, doorY + 11, 2, 2, '#e9c374');
    rr(g, doorX - 3, h - 1, 18, 2, '#b8a888');
  };

  if (kind === 'office') {
    rr(g, 6, 12, w - 12, h - 12, '#8fa3b8');
    rr(g, 6, 12, w - 12, 4, '#72869c');
    rr(g, 2, 6, w - 4, 8, '#4c5a6e');
    rr(g, 2, 6, w - 4, 2, '#64758c');
    if (snow) rr(g, 2, 5, w - 4, 2, '#ffffff');
    rr(g, 28, 0, 16, 6, '#4c5a6e');
    if (level >= 3) {
      // rooftop garden
      rr(g, 10, 2, 14, 4, '#4e9640');
      rr(g, 48, 2, 14, 4, '#4e9640');
    }
    windowsRow(g, 11, 19, 4, 2, 14, 13, night);
    signBoard(g, w / 2, 40, 'coin', level, '#eef3f8');
    drawDoor('#3d4a5c', '#9fd0e8');
  } else if (kind === 'cafe') {
    rr(g, 5, 24, w - 10, h - 24, '#f3e3c8');
    pitchedRoof(g, w, 6, '#c96a4a', '#b5563c', snow);
    for (let x = 8; x < w - 8; x += 6) {
      rr(g, x, 36, 3, 6, '#e04b3a');
      rr(g, x + 3, 36, 3, 6, '#fff6e8');
    }
    rr(g, 9, 44, 16, 12, '#4a3b30');
    rr(g, 10, 45, 14, 10, night ? '#ffe9b0' : '#bfe3f2');
    rr(g, w - 25, 44, 16, 12, '#4a3b30');
    rr(g, w - 24, 45, 14, 10, night ? '#ffe9b0' : '#bfe3f2');
    signBoard(g, w / 2, 24, 'cup', level, '#fff6e8');
    drawDoor('#7a4a2b', '#ffe9b0');
    if (level >= 2) { // terrace table
      ellipse(g, 14, h - 3, 6, 2.5, '#ffffff');
      rr(g, 13, h - 6, 2, 3, '#8a5a36');
      ellipse(g, w - 14, h - 3, 6, 2.5, '#ffffff');
      rr(g, w - 15, h - 6, 2, 3, '#8a5a36');
    }
  } else if (kind === 'shop') {
    rr(g, 4, 22, w - 8, h - 22, '#f7ead2');
    rr(g, 1, 14, w - 2, 9, '#3f7a8c');
    rr(g, 1, 14, w - 2, 2, '#5498ac');
    if (snow) rr(g, 1, 13, w - 2, 2, '#ffffff');
    signBoard(g, w / 2, 2, 'bag', level, '#fff6e8');
    for (let x = 7; x < w - 7; x += 6) {
      rr(g, x, 30, 3, 5, '#3f7a8c');
      rr(g, x + 3, 30, 3, 5, '#fff6e8');
    }
    rr(g, 8, 38, 20, 16, '#4a3b30');
    rr(g, 9, 39, 18, 14, night ? '#ffe9b0' : '#cfe8f5');
    rr(g, 11, 45, 4, 5, '#e04b3a');
    rr(g, 17, 43, 4, 7, '#43a95c');
    rr(g, 22, 46, 4, 4, '#f2b83b');
    drawDoor('#5e7a52', '#cfe8f5');
    // crates
    rr(g, w - 16, h - 8, 8, 8, '#a8744a');
    rr(g, w - 15, h - 7, 6, 2, '#8a5a36');
    if (level >= 2) {
      rr(g, 6, h - 8, 8, 8, '#a8744a');
      rr(g, 7, h - 12, 6, 5, '#c98d54');
    }
  } else if (kind === 'library') {
    rr(g, 5, 26, w - 10, h - 26, '#e8dcc0');
    pitchedRoof(g, w, 8, '#8a5644', '#7a4a3a', snow);
    // columns
    for (const cx of [10, 20, w - 23, w - 13]) {
      rr(g, cx, 34, 4, h - 34, '#f5eedd');
      rr(g, cx, 34, 1, h - 34, '#d8c9a8');
    }
    windowsRow(g, 14, 38, 1, 1, 14, 13, night);
    windowsRow(g, w - 21, 38, 1, 1, 14, 13, night);
    // round window
    ellipse(g, w / 2, 30, 5, 5, '#4a3b30');
    ellipse(g, w / 2, 30, 4, 4, night ? '#ffe9b0' : '#bfe3f2');
    signBoard(g, w / 2, 14, 'book', level, '#eef5e8');
    drawDoor('#6b4630', '#cfe8f5');
  } else if (kind === 'sentou') {
    rr(g, 5, 24, w - 10, h - 24, '#4a5e8c');
    rr(g, 5, 24, w - 10, 3, '#3c4e78');
    pitchedRoof(g, w, 6, '#33415e', '#28334c', snow);
    // chimney
    rr(g, w - 16, 2, 7, 12, '#8a8f98');
    rr(g, w - 17, 0, 9, 3, '#6b7078');
    windowsRow(g, 10, 34, 1, 1, 14, 13, night, '#ffd9a0');
    windowsRow(g, w - 17, 34, 1, 1, 14, 13, night, '#ffd9a0');
    signBoard(g, w / 2, 22, 'bath', level, '#eaf3fd');
    drawDoor('#5e4632', '#ffd9a0');
    // noren curtain over door
    for (let i = 0; i < 3; i++) {
      rr(g, doorX + i * 4, doorY - 6, 4, 7, '#2e4a7a');
      rr(g, doorX + i * 4, doorY - 6, 4, 1, '#ffffff');
    }
    // wooden bucket
    rr(g, 10, h - 7, 8, 6, '#c98d54');
    rr(g, 10, h - 5, 8, 1, '#8a5a36');
    if (level >= 2) {
      rr(g, w - 18, h - 7, 8, 6, '#c98d54');
      rr(g, w - 18, h - 5, 8, 1, '#8a5a36');
    }
  } else if (kind === 'arcade') {
    rr(g, 4, 20, w - 8, h - 20, '#3c3358');
    rr(g, 1, 12, w - 2, 9, '#2a2342');
    if (snow) rr(g, 1, 11, w - 2, 2, '#ffffff');
    signBoard(g, w / 2, 0, 'note', level, '#241d3d');
    // neon dots
    const neon = ['#f2506e', '#59d9f2', '#ffd94d', '#7df29a'];
    for (let x = 6; x < w - 6; x += 6) {
      rr(g, x, 23, 3, 3, neon[Math.floor(x / 6) % neon.length]);
    }
    rr(g, 8, 34, 18, 16, '#241d3d');
    rr(g, 9, 35, 16, 14, night ? '#8a6fd4' : '#5e5490');
    rr(g, 12, 39, 3, 6, '#f2506e');
    rr(g, 18, 37, 3, 8, '#59d9f2');
    rr(g, w - 26, 34, 18, 16, '#241d3d');
    rr(g, w - 25, 35, 16, 14, night ? '#8a6fd4' : '#5e5490');
    rr(g, w - 21, 38, 3, 7, '#ffd94d');
    rr(g, w - 15, 40, 3, 5, '#7df29a');
    drawDoor('#4a3b8c', '#b8a8f0');
    if (level >= 3) {
      // star on roof
      g.drawImage(iconSprite('star'), w / 2 - 14, 2);
      g.drawImage(iconSprite('star'), w / 2 + 5, 2);
    }
  } else { // house
    const wall = HOUSE_WALLS[variant % HOUSE_WALLS.length];
    const [roof, roof2] = HOUSE_ROOFS[variant % HOUSE_ROOFS.length];
    rr(g, 6, 26, w - 12, h - 26, wall);
    pitchedRoof(g, w, 8, roof, roof2, snow);
    rr(g, w - 18, 6, 6, 12, '#a89880');
    if (snow) rr(g, w - 18, 5, 6, 2, '#ffffff');
    windowsRow(g, 11, 36, 1, 1, 14, 13, night);
    windowsRow(g, w - 18, 36, 1, 1, 14, 13, night);
    if (level >= 2) windowsRow(g, 11, 50, 1, 1, 14, 13, night);
    drawDoor('#7a4a2b', '#cfe8f5');
    // mailbox + fence
    rr(g, w / 2 + 12, h - 9, 6, 5, '#e04b3a');
    rr(g, w / 2 + 14, h - 4, 2, 4, '#6b4630');
    for (let x = 4; x < w - 4; x += 7) {
      if (Math.abs(x - w / 2) < 10) continue;
      rr(g, x, h - 7, 2, 7, '#d8c9a8');
    }
    rr(g, 4, h - 5, w / 2 - 14, 1, '#d8c9a8');
    rr(g, w / 2 + 10, h - 5, w / 2 - 14, 1, '#d8c9a8');
  }

  if (kind !== 'house' && kind !== 'office') levelDecor(g, w, h, level, night);
  else if (level >= 3) levelDecor(g, w, h, level, night);
  return cv;
}

/** bench positions inside a park plot, relative to plot origin */
export function parkBenches(level: number): [number, number][] {
  const all: [number, number][] = [[20, 54], [52, 54], [20, 36], [52, 36]];
  return all.slice(0, level + 1);
}

// ---------- scene ----------
export interface DrawOpts {
  mode: 'normal' | 'build' | 'upgrade';
  selectedPlot: number;
  selectedPerson: number;
  upgradeable: Set<number>;
}

function tintFor(phase: number): string | null {
  const stops: [number, [number, number, number, number]][] = [
    [0, [255, 170, 90, 0.13]],
    [0.12, [255, 190, 110, 0]],
    [0.5, [255, 160, 80, 0]],
    [0.62, [255, 120, 60, 0.17]],
    [0.74, [24, 34, 96, 0.34]],
    [0.94, [24, 34, 96, 0.34]],
    [1, [255, 170, 90, 0.13]],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const [p0, c0] = stops[i];
    const [p1, c1] = stops[i + 1];
    if (phase >= p0 && phase <= p1) {
      const t = (phase - p0) / (p1 - p0);
      const c = c0.map((v, k) => v + (c1[k] - v) * t);
      if (c[3] < 0.01) return null;
      return `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${c[3].toFixed(3)})`;
    }
  }
  return null;
}

export function isNight(dayT: number): boolean {
  return dayT >= 0.7 || dayT < 0.05;
}

export class Renderer {
  private off: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private groundCache = new Map<string, HTMLCanvasElement>();
  private glowCache: HTMLCanvasElement | null = null;

  private lampGlow(): HTMLCanvasElement {
    if (this.glowCache) return this.glowCache;
    const cv = document.createElement('canvas');
    cv.width = 40;
    cv.height = 40;
    const g = cv.getContext('2d')!;
    const grad = g.createRadialGradient(20, 20, 1, 20, 20, 20);
    grad.addColorStop(0, 'rgba(255,233,138,0.35)');
    grad.addColorStop(1, 'rgba(255,233,138,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(20, 20, 20, 0, Math.PI * 2);
    g.fill();
    this.glowCache = cv;
    return cv;
  }
  private buildingCache = new Map<string, HTMLCanvasElement>();

  constructor() {
    this.off = document.createElement('canvas');
    this.off.width = W;
    this.off.height = H;
    this.g = this.off.getContext('2d')!;
  }

  private ground(state: GameState, season: Season): HTMLCanvasElement {
    const key = `${season}|${state.plots.map((p) => p.kind ?? '-').join(',')}`;
    let cv = this.groundCache.get(key);
    if (!cv) {
      if (this.groundCache.size > 8) this.groundCache.clear();
      cv = drawGround(state, season);
      this.groundCache.set(key, cv);
    }
    return cv;
  }

  private building(plot: Plot, season: Season, night: boolean): HTMLCanvasElement {
    const key = `${plot.kind}|${plot.level}|${season}|${night ? 1 : 0}|${plot.index}`;
    let cv = this.buildingCache.get(key);
    if (!cv) {
      if (this.buildingCache.size > 120) this.buildingCache.clear();
      cv = drawBuildingArt(plot.kind!, plot.level, season, night, plot.index);
      this.buildingCache.set(key, cv);
    }
    return cv;
  }

  draw(state: GameState, main: CanvasRenderingContext2D, scale: number, opts: DrawOpts) {
    const g = this.g;
    const season = seasonOf(state.month);
    const night = isNight(state.dayT);
    const t = state.time;
    g.drawImage(this.ground(state, season), 0, 0);

    // empty-lot signs
    for (const p of state.plots) {
      if (p.index === PLAZA_INDEX || p.kind) continue;
      const cx = p.x + PLOT_W / 2;
      rr(g, cx - 1, p.y + 44, 2, 10, '#7a4a2b');
      rr(g, cx - 11, p.y + 32, 22, 12, '#4a3428');
      rr(g, cx - 10, p.y + 33, 20, 10, '#fff6e8');
      rr(g, cx - 7, p.y + 36, 14, 2, '#b5563c');
      rr(g, cx - 7, p.y + 40, 9, 2, '#8a7a5e');
    }

    // y-sorted entities
    interface Ent { y: number; draw: () => void }
    const ents: Ent[] = [];

    for (const p of state.plots) {
      if (p.index === PLAZA_INDEX) {
        ents.push({ y: FOUNTAIN.y + 12, draw: () => this.drawFountain(g, t, state.rank >= 4) });
        ents.push({ y: p.y + PLOT_H, draw: () => this.drawPlazaDecor(g, state, season, night, t) });
        continue;
      }
      if (!p.kind) continue;
      const art = this.building(p, season, night);
      ents.push({
        // park art is mostly ground/benches: draw it behind people inside the park
        y: p.kind === 'park' ? p.y + 34 : p.y + PLOT_H,
        draw: () => {
          g.drawImage(art, p.x, p.y);
          // sentou steam
          if (p.kind === 'sentou' && !night) {
            for (let i = 0; i < 3; i++) {
              const ph = (t * 0.35 + i / 3) % 1;
              ellipse(g, p.x + PLOT_W - 13 + Math.sin(ph * 6) * 2, p.y - 2 - ph * 12,
                2.5 + ph * 3, 1.8 + ph * 2, `rgba(255,255,255,${0.5 * (1 - ph)})`);
            }
          }
        },
      });
    }
    for (const [tx, ty, s, v] of TREES) {
      ents.push({ y: ty, draw: () => drawTreeShape(g, tx, ty, s, season, v) });
    }
    for (const [lx, ly] of LAMPS) {
      ents.push({
        y: ly,
        draw: () => {
          rr(g, lx - 1, ly - 14, 2, 14, '#4a5560');
          rr(g, lx - 3, ly - 18, 6, 5, '#33415e');
          rr(g, lx - 2, ly - 17, 4, 3, night ? '#ffe98a' : '#d8e4ec');
        },
      });
    }
    for (const person of state.people) {
      if (person.state === 'inside' || person.state === 'sleep' || person.state === 'work') continue;
      ents.push({ y: person.y, draw: () => this.drawPerson(g, person, t) });
    }
    ents.sort((a, b) => a.y - b.y);
    for (const e of ents) e.draw();

    // clouds
    for (const c of state.clouds) {
      const cy = c.y;
      const col = season === 'summer' ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.75)';
      ellipse(g, c.x, cy, 16 * c.s, 5 * c.s, col);
      ellipse(g, c.x - 8 * c.s, cy + 2, 10 * c.s, 4 * c.s, col);
      ellipse(g, c.x + 9 * c.s, cy + 2, 11 * c.s, 4 * c.s, col);
      if (season === 'summer') {
        ellipse(g, c.x, cy - 6 * c.s, 10 * c.s, 6 * c.s, col);
        ellipse(g, c.x - 3 * c.s, cy - 11 * c.s, 6 * c.s, 5 * c.s, col);
      }
    }

    // particles
    for (const pt of state.particles) {
      const a = Math.max(0, pt.life / pt.maxLife);
      g.globalAlpha = a;
      if (pt.kind === 'heart') {
        g.drawImage(iconSprite('heart'), pt.x - 4, pt.y - 4);
      } else if (pt.kind === 'confetti') {
        rr(g, pt.x, pt.y, 2, 3, pt.color);
      } else if (pt.kind === 'petal' || pt.kind === 'leaf') {
        rr(g, pt.x, pt.y, 2, 2, pt.color);
      } else {
        rr(g, pt.x, pt.y, pt.size, pt.size, pt.color);
      }
      g.globalAlpha = 1;
    }

    // day/night tint + lamp glow
    const tint = tintFor(state.dayT);
    if (tint) {
      g.fillStyle = tint;
      g.fillRect(0, 0, W, H);
    }
    if (night) {
      const glow = this.lampGlow();
      for (const [lx, ly] of LAMPS) {
        g.drawImage(glow, lx - 20, ly - 36);
      }
      // stars
      const rnd = seeded(777);
      g.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 0; i < 26; i++) {
        const sx = rnd() * W;
        const sy = rnd() * 60;
        if (Math.sin(t * 2 + i * 1.7) > -0.2) g.fillRect(sx, sy, 1, 1);
      }
    }

    // mode highlights
    const pulse = 0.55 + Math.sin(t * 5) * 0.3;
    for (const p of state.plots) {
      if (p.index === PLAZA_INDEX) continue;
      let color: string | null = null;
      if (opts.mode === 'build' && !p.kind) color = `rgba(255,217,77,${pulse})`;
      if (opts.mode === 'upgrade' && p.kind && opts.upgradeable.has(p.index)) color = `rgba(125,242,154,${pulse})`;
      if (p.index === opts.selectedPlot) color = 'rgba(255,255,255,0.95)';
      if (color) {
        g.strokeStyle = color;
        g.lineWidth = 2;
        g.strokeRect(p.x + 1, p.y + 1, PLOT_W - 2, PLOT_H - 2);
      }
    }

    // blit to main canvas (crisp pixels), then hi-res text layer
    main.imageSmoothingEnabled = false;
    main.setTransform(scale, 0, 0, scale, 0, 0);
    main.drawImage(this.off, 0, 0);

    // speech / thought bubbles
    for (const person of state.people) {
      if (person.bubbleT <= 0 || person.state === 'inside' || person.state === 'sleep' || person.state === 'work') continue;
      this.drawBubble(main, person);
    }
    // floating texts (+¥300 etc.)
    main.textAlign = 'center';
    for (const f of state.floats) {
      const a = Math.min(1, f.life / 0.4);
      main.globalAlpha = a;
      main.font = 'bold 8px system-ui, sans-serif';
      main.lineWidth = 2.5;
      main.strokeStyle = 'rgba(58,42,32,0.9)';
      main.strokeText(f.text, f.x, f.y);
      main.fillStyle = f.color;
      main.fillText(f.text, f.x, f.y);
      main.globalAlpha = 1;
    }
    main.setTransform(1, 0, 0, 1, 0, 0);
  }

  private drawBubble(main: CanvasRenderingContext2D, p: Person) {
    const hasText = p.bubble.length > 0;
    const hasIcon = p.bubbleIcon.length > 0;
    if (!hasText && !hasIcon) return;
    main.font = '7px system-ui, sans-serif';
    const textW = hasText ? main.measureText(p.bubble).width : 0;
    const w = Math.max(14, textW + (hasIcon ? 16 : 8));
    const h = 13;
    let x = p.x - w / 2;
    x = Math.max(2, Math.min(W - w - 2, x));
    const y = Math.max(2, p.y - 34);
    main.fillStyle = 'rgba(255,251,240,0.96)';
    main.strokeStyle = '#8a7a5e';
    main.lineWidth = 0.8;
    main.beginPath();
    main.roundRect(x, y, w, h, 4);
    main.fill();
    main.stroke();
    // tail
    main.beginPath();
    main.moveTo(p.x - 2.5, y + h - 0.5);
    main.lineTo(p.x + 2.5, y + h - 0.5);
    main.lineTo(p.x, y + h + 3.5);
    main.closePath();
    main.fill();
    if (hasIcon) {
      main.imageSmoothingEnabled = false;
      main.drawImage(iconSprite(p.bubbleIcon), x + 3, y + 2, 9, 9);
    }
    if (hasText) {
      main.fillStyle = '#4a3b30';
      main.textAlign = 'left';
      main.fillText(p.bubble, x + (hasIcon ? 14 : 4), y + 9.5);
    }
  }

  private drawPerson(g: CanvasRenderingContext2D, p: Person, t: number) {
    const bob = p.moving ? Math.abs(Math.sin(p.animT * 10)) * 1 : Math.sin(t * 2 + p.id) * 0.4;
    ellipse(g, p.x, p.y + 1, 5, 2, 'rgba(0,0,0,0.2)');
    if (p.boostT > 0) {
      ellipse(g, p.x, p.y - 7, 9, 10, 'rgba(255,217,77,0.28)');
    }
    const frame = p.moving ? [1, 0, 2, 0][Math.floor(p.animT * 7) % 4] : 0;
    const spr = personSprite(p, p.dir, frame);
    const dx = Math.round(p.x - 6);
    const dy = Math.round(p.y - 17 - bob);
    if (p.state === 'sit') {
      // seated: crop legs, bench drawn in building art behind
      g.drawImage(spr, 0, 0, 12, 13, dx, Math.round(p.y - 15), 12, 13);
    } else if (p.flip) {
      g.save();
      g.translate(dx + 12, dy);
      g.scale(-1, 1);
      g.drawImage(spr, 0, 0);
      g.restore();
    } else {
      g.drawImage(spr, dx, dy);
    }
    if (p.bagT > 0 && p.state !== 'sit') {
      const bx = p.flip ? dx - 2 : dx + 10;
      rr(g, bx, dy + 10, 4, 5, '#f2d492');
      rr(g, bx, dy + 10, 4, 1, '#c9a24a');
      rr(g, bx + 1, dy + 8, 2, 2, '#8a5a2b');
    }
    if (p.visitor) {
      // small camera-ish dot to tell visitors apart: tiny flag on head? use satchel strap
      rr(g, dx + 3, dy + 9, 6, 1, '#8a5a2b');
    }
  }

  private drawFountain(g: CanvasRenderingContext2D, t: number, golden: boolean) {
    const cx = FOUNTAIN.x;
    const cy = FOUNTAIN.y;
    ellipse(g, cx, cy + 10, 18, 5, 'rgba(0,0,0,0.15)');
    ellipse(g, cx, cy + 7, 18, 7, golden ? '#d9b45a' : '#b8c4cc');
    ellipse(g, cx, cy + 6, 15, 5.5, '#7ec8e8');
    ellipse(g, cx - 3, cy + 5, 7, 2.5, '#a8dcf5');
    rr(g, cx - 2, cy - 8, 4, 13, golden ? '#c9a24a' : '#9fb2bc');
    rr(g, cx - 6, cy - 11, 12, 3, golden ? '#e9c374' : '#b8c4cc');
    for (let i = 0; i < 8; i++) {
      const ph = (t * 1.3 + i / 8) % 1;
      const ang = (i / 8) * Math.PI * 2;
      const dx = Math.cos(ang) * 10 * ph;
      const dy = -11 + 16 * ph * ph;
      rr(g, cx + dx, cy + dy, 1, 2, '#cfeeff');
    }
  }

  private drawPlazaDecor(g: CanvasRenderingContext2D, state: GameState, season: Season, night: boolean, t: number) {
    const plaza = state.plots[PLAZA_INDEX];
    const event = isEventDay(state.month, state.day);
    drawBench(g, plaza.x + 14, plaza.y + 52);
    drawBench(g, plaza.x + PLOT_W - 14, plaza.y + 52);
    if (state.rank >= 4) {
      // celebration flags around plaza
      const cols = ['#e04b3a', '#f2b83b', '#43a95c', '#3a7bd5', '#ef7fae'];
      for (const px of [plaza.x + 4, plaza.x + PLOT_W - 4]) {
        rr(g, px - 1, plaza.y + 6, 2, 30, '#6b4630');
      }
      for (let i = 0; i <= 10; i++) {
        const fx = plaza.x + 4 + (i / 10) * (PLOT_W - 8);
        const fy = plaza.y + 7 + Math.sin((i / 10) * Math.PI) * 5;
        rr(g, fx, fy, 4, 5, cols[i % cols.length]);
      }
    }
    if (!event) return;
    if (season === 'spring') {
      // picnic sheets
      rr(g, plaza.x + 6, plaza.y + 40, 16, 10, '#f28bb4');
      rr(g, plaza.x + 8, plaza.y + 42, 12, 6, '#fff6e8');
      rr(g, plaza.x + PLOT_W - 22, plaza.y + 40, 16, 10, '#7ec8e8');
      rr(g, plaza.x + PLOT_W - 20, plaza.y + 42, 12, 6, '#fff6e8');
    } else if (season === 'summer') {
      // festival stalls + lanterns
      for (const sx of [plaza.x + 2, plaza.x + PLOT_W - 20]) {
        rr(g, sx, plaza.y + 34, 18, 14, '#8a5a36');
        for (let x = 0; x < 18; x += 4) {
          rr(g, sx + x, plaza.y + 28, 2, 6, '#e04b3a');
          rr(g, sx + x + 2, plaza.y + 28, 2, 6, '#fff6e8');
        }
        rr(g, sx + 2, plaza.y + 38, 14, 3, '#f2d492');
      }
      for (let i = 0; i <= 8; i++) {
        const fx = plaza.x + 6 + (i / 8) * (PLOT_W - 12);
        const fy = plaza.y + 10 + Math.sin((i / 8) * Math.PI) * 4;
        ellipse(g, fx, fy, 2.5, 3, night ? '#ffe98a' : '#f28b6d');
      }
    } else if (season === 'autumn') {
      // fallen leaves piles
      const rnd = seeded(4242);
      for (let i = 0; i < 30; i++) {
        rr(g, plaza.x + 4 + rnd() * (PLOT_W - 8), plaza.y + 30 + rnd() * 32, 2, 2,
          ['#e08a3c', '#c96a2e', '#f2b83b'][i % 3]);
      }
    } else {
      // snowman
      const sx = plaza.x + 14;
      const sy = plaza.y + 48;
      ellipse(g, sx, sy, 7, 5, '#ffffff');
      ellipse(g, sx, sy - 8, 5, 4.5, '#ffffff');
      rr(g, sx - 2, sy - 10, 1, 1, '#33415e');
      rr(g, sx + 1, sy - 10, 1, 1, '#33415e');
      rr(g, sx, sy - 8, 3, 1, '#f07f3c');
      rr(g, sx - 4, sy - 14, 8, 2, '#e04b3a');
      rr(g, sx - 3, sy - 17, 6, 3, '#e04b3a');
      void t;
    }
  }
}
