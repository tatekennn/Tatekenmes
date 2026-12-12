'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './town.module.css';

// 覇気タウン — original pixel-art town. All art is drawn from code below;
// no external assets. Residents wander, gain 覇気 over time, and new
// residents move in as banked 覇気ポイント reach thresholds.

const W = 320;
const H = 224;
const POP_CAP = 24;
const LIBRARY_POP = 9;
const DAY_SECONDS = 180;
const SAVE_KEY = 'haki-town-v1';

type Dir = 'down' | 'up' | 'side';

interface Resident {
  id: number;
  name: string;
  x: number;
  y: number; // feet position (logical px)
  tx: number;
  ty: number;
  state: 'idle' | 'walk';
  wait: number;
  speed: number;
  dir: Dir;
  flip: boolean;
  animT: number;
  energy: number; // 0..100
  hair: number;
  skin: number;
  clothes: number;
  pants: number;
  style: number; // hair style 0..3
  bubble: string;
  bubbleT: number;
  boostT: number;
  cooldown: number;
  stuckT: number;
  lastX: number;
  lastY: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Building {
  kind: string;
  label: string;
  art: Rect;
  foot: Rect;
  door: { x: number; y: number };
  locked?: boolean;
}

const BUILDINGS: Building[] = [
  { kind: 'office', label: '会社', art: { x: 14, y: 8, w: 66, h: 70 }, foot: { x: 18, y: 58, w: 58, h: 18 }, door: { x: 47, y: 84 } },
  { kind: 'library', label: '図書館', art: { x: 126, y: 6, w: 68, h: 62 }, foot: { x: 130, y: 50, w: 60, h: 16 }, door: { x: 160, y: 74 }, locked: true },
  { kind: 'cafe', label: 'カフェ', art: { x: 238, y: 12, w: 68, h: 58 }, foot: { x: 242, y: 52, w: 60, h: 16 }, door: { x: 272, y: 76 } },
  { kind: 'shop', label: 'お店', art: { x: 12, y: 96, w: 58, h: 50 }, foot: { x: 16, y: 130, w: 50, h: 14 }, door: { x: 41, y: 152 } },
  { kind: 'house', label: '家', art: { x: 18, y: 162, w: 54, h: 48 }, foot: { x: 22, y: 194, w: 46, h: 14 }, door: { x: 45, y: 214 } },
  { kind: 'house2', label: '家', art: { x: 248, y: 162, w: 54, h: 48 }, foot: { x: 252, y: 194, w: 46, h: 14 }, door: { x: 275, y: 214 } },
];

const FOUNTAIN: Rect = { x: 145, y: 117, w: 30, h: 17 };

const TREES: { x: number; y: number; s: number }[] = [
  { x: 102, y: 44, s: 1 }, { x: 216, y: 40, s: 1 }, { x: 96, y: 96, s: 0.85 },
  { x: 224, y: 92, s: 0.9 }, { x: 258, y: 108, s: 1.1 }, { x: 296, y: 104, s: 0.95 },
  { x: 250, y: 140, s: 0.9 }, { x: 300, y: 142, s: 1.05 }, { x: 92, y: 170, s: 1 },
  { x: 228, y: 176, s: 0.9 }, { x: 118, y: 204, s: 0.85 }, { x: 204, y: 206, s: 0.95 },
  { x: 30, y: 88, s: 0.8 }, { x: 306, y: 84, s: 0.8 },
];

const LAMPS = [
  { x: 106, y: 114 }, { x: 214, y: 114 }, { x: 106, y: 154 }, { x: 214, y: 154 },
];

const HAIR: [string, string][] = [
  ['#2b2320', '#171210'], ['#6b4423', '#4a2d15'], ['#e8c15a', '#c2942f'],
  ['#b5502a', '#86381b'], ['#f2a7c3', '#d1769b'], ['#4a6fd4', '#324e9c'],
  ['#cfcfcf', '#a3a3a3'], ['#4f9e57', '#356b3b'],
];
const SKIN: [string, string][] = [
  ['#ffe0bd', '#f0c28c'], ['#f7cfa5', '#dfa771'], ['#e0ac7e', '#c18452'],
  ['#b97a4e', '#8f552c'], ['#8a5a36', '#68401f'],
];
const CLOTHES: [string, string][] = [
  ['#e04b3a', '#b23324'], ['#3a7bd5', '#28599c'], ['#43a95c', '#2f7a40'],
  ['#f2b83b', '#cc9220'], ['#8b5cc7', '#653f96'], ['#2bb3a3', '#1d8276'],
  ['#f07f3c', '#c25e24'], ['#ef7fae', '#c75884'], ['#f5f2ea', '#cfc8b8'],
  ['#33415e', '#232e44'], ['#7a4a2b', '#5a3520'], ['#59b7d9', '#3a8cad'],
];
const PANTS = ['#3c4a63', '#5a4632', '#44484f', '#6b7a5e', '#7a3b4f', '#2e5e6b'];

const NAMES = [
  'ゆうた', 'さくら', 'けん', 'みお', 'はる', 'そら', 'りん', 'だいち', 'ゆき', 'かえで',
  'あおい', 'れん', 'ひな', 'そうた', 'めい', 'かい', 'つむぎ', 'りく', 'のあ', 'いつき',
  'すず', 'はると', 'あかり', 'ゆうき', 'ことね', 'しゅん', 'まな', 'たいよう', 'ふうか', 'げんき',
];

const PHRASES = [
  '今日もやるぞ', '覇気みなぎってきた', 'コーヒー飲みたい', 'いい天気だなあ',
  '仕事がはかどる', '散歩って最高', 'おなかすいた', '新しいお店、気になる',
  '噴水きれい', '今日も一歩前進', 'がんばるぞー', '昼寝したい…',
  'この町、好きだな', '花が咲いてる', 'やる気スイッチ入った', 'あと少しで終わる',
  '空が広いなあ', '深呼吸しよう', '本でも読むか', '風が気持ちいい',
  '今日の自分、いい感じ', 'コツコツいこう', 'お茶にしよう', '夕日が楽しみ',
];
const THANKS = ['ありがとう！', '覇気もらった！', 'やる気出た！', 'うれしい！'];

// --- character sprites: 12x16 token maps, palette-swapped per resident ---
// O outline, H/h hair, S/s skin, E eye, R blush, C/c clothes, P pants, B shoes
const HEAD: Record<Dir, string[]> = {
  down: [
    '....OOOO....',
    '...OHHHHO...',
    '..OHHHHHHO..',
    '..OHSSSSHO..',
    '..OSESSESO..',
    '..ORSSSRSO..',
    '...OSSSSO...',
  ],
  up: [
    '....OOOO....',
    '...OHHHHO...',
    '..OHHHHHHO..',
    '..OHHHHHHO..',
    '..OHHhhHHO..',
    '..OHHHHHHO..',
    '...OHHHHO...',
  ],
  side: [
    '....OOOO....',
    '...OHHHHO...',
    '..OHHHHHHO..',
    '..OHHHSSSO..',
    '..OHHSSSEO..',
    '..OHHSSRSO..',
    '...OHSSSO...',
  ],
};
const TORSO = [
  '..OCCCCCCO..',
  '.OSCCCCCCSO.',
  '.SOCCCCCCOS.',
];
const TORSO_SIDE = [
  '..OCCCCCCO..',
  '...OCCCCSO..',
  '...OCCCCO...',
];
const LEGS: string[][] = [
  [ // stand
    '...OPPPPO...',
    '...OPP.PO...',
    '...OP..PO...',
    '...OB..BO...',
    '..OBB..BBO..',
    '............',
  ],
  [ // step A
    '...OPPPPO...',
    '..OPP.PPO...',
    '..OP...PO...',
    '..OB....B...',
    '.OBB...BBO..',
    '............',
  ],
  [ // step B
    '...OPPPPO...',
    '...OPP.PPO..',
    '...OP...PO..',
    '....B...BO..',
    '..OBB...BBO.',
    '............',
  ],
];

// hair-style overlays: [x, y, token] extra pixels per direction
const STYLE_OVERLAY: Record<number, Record<Dir, [number, number, string][]>> = {
  0: { down: [], up: [], side: [] }, // short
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
  3: { // cap (clothes color)
    down: [[3, 1, 'C'], [4, 1, 'C'], [5, 1, 'C'], [6, 1, 'C'], [7, 1, 'C'], [8, 1, 'C'], [2, 2, 'c'], [3, 2, 'C'], [4, 2, 'C'], [5, 2, 'C'], [6, 2, 'C'], [7, 2, 'C'], [8, 2, 'C'], [9, 2, 'c']],
    up: [[3, 1, 'C'], [4, 1, 'C'], [5, 1, 'C'], [6, 1, 'C'], [7, 1, 'C'], [8, 1, 'C'], [2, 2, 'c'], [3, 2, 'C'], [4, 2, 'C'], [5, 2, 'C'], [6, 2, 'C'], [7, 2, 'C'], [8, 2, 'C'], [9, 2, 'c']],
    side: [[3, 1, 'C'], [4, 1, 'C'], [5, 1, 'C'], [6, 1, 'C'], [7, 1, 'C'], [8, 1, 'C'], [8, 2, 'C'], [9, 2, 'C'], [10, 2, 'c']],
  },
};

function frameMap(dir: Dir, frame: number): string[] {
  const torso = dir === 'side' ? TORSO_SIDE : TORSO;
  return [...HEAD[dir], ...torso, ...LEGS[frame]];
}

const spriteCache = new Map<string, HTMLCanvasElement>();

function getSprite(r: Resident, dir: Dir, frame: number): HTMLCanvasElement {
  const key = `${r.hair}-${r.skin}-${r.clothes}-${r.pants}-${r.style}-${dir}-${frame}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = 12;
  cv.height = 17; // +1 for bun
  const g = cv.getContext('2d')!;
  const pal: Record<string, string> = {
    O: '#3a2a20',
    H: HAIR[r.hair][0], h: HAIR[r.hair][1],
    S: SKIN[r.skin][0], s: SKIN[r.skin][1],
    E: '#2b2320', R: '#f2a0a0',
    C: CLOTHES[r.clothes][0], c: CLOTHES[r.clothes][1],
    P: PANTS[r.pants], B: '#4a3428',
  };
  const rows = frameMap(dir, frame);
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < 12; x++) {
      const t = rows[y][x];
      if (t === '.' || !pal[t]) continue;
      g.fillStyle = pal[t];
      g.fillRect(x, y + 1, 1, 1);
    }
  }
  for (const [x, y, t] of STYLE_OVERLAY[r.style][dir]) {
    if (!pal[t]) continue;
    g.fillStyle = pal[t];
    g.fillRect(x, y + 1, 1, 1);
  }
  spriteCache.set(key, cv);
  return cv;
}

// deterministic pseudo-random for ground decoration
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
}

function drawGround(libraryBuilt: boolean): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  const rnd = seeded(20261212);
  // grass checker
  for (let y = 0; y < H; y += 8) {
    for (let x = 0; x < W; x += 8) {
      rr(g, x, y, 8, 8, ((x + y) / 8) % 2 === 0 ? '#79c25a' : '#71b854');
    }
  }
  // park patch (right middle)
  rr(g, 236, 88, 80, 64, '#6cb34f');
  for (let i = 0; i < 90; i++) {
    const x = Math.floor(rnd() * W);
    const y = Math.floor(rnd() * H);
    rr(g, x, y, 2, 1, rnd() > 0.5 ? '#84cc66' : '#67ab4b');
  }
  // paths
  const path = (x: number, y: number, w: number, h: number) => {
    rr(g, x, y, w, h, '#e6d29b');
    rr(g, x, y, w, 1, '#d3ba7e');
    rr(g, x, y + h - 1, w, 1, '#d3ba7e');
    for (let i = 0; i < w * h / 90; i++) {
      rr(g, x + Math.floor(rnd() * w), y + Math.floor(rnd() * h), 2, 1, '#dcc488');
    }
  };
  path(0, 124, W, 16); // main street
  path(152, 66, 16, H - 66); // center avenue to entrance
  path(40, 76, 14, 48); // office door down
  path(265, 68, 14, 56); // cafe door down
  path(34, 140, 14, 12); // shop door
  path(38, 206, 14, 18);
  path(268, 206, 14, 18);
  // plaza paving
  g.fillStyle = '#e8dcc4';
  g.beginPath();
  g.ellipse(160, 132, 58, 34, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#cbb98f';
  g.lineWidth = 1;
  for (let r = 12; r <= 56; r += 11) {
    g.beginPath();
    g.ellipse(160, 132, r, r * 0.58, 0, 0, Math.PI * 2);
    g.stroke();
  }
  // library lot (before construction)
  if (!libraryBuilt) {
    rr(g, 128, 44, 64, 24, '#c9a876');
    for (let i = 0; i < 40; i++) {
      rr(g, 128 + Math.floor(rnd() * 64), 44 + Math.floor(rnd() * 24), 2, 1, '#b8945f');
    }
  }
  // flowers
  const flowerCols = ['#f28bb4', '#f7d154', '#ffffff', '#f28b6d', '#b48ce8'];
  for (let i = 0; i < 70; i++) {
    const x = 4 + Math.floor(rnd() * (W - 8));
    const y = 4 + Math.floor(rnd() * (H - 8));
    if (y > 120 && y < 144) continue;
    rr(g, x, y, 2, 2, flowerCols[Math.floor(rnd() * flowerCols.length)]);
    rr(g, x, y + 2, 1, 2, '#4e8f3a');
  }
  return cv;
}

function windows(g: CanvasRenderingContext2D, x: number, y: number, cols: number, rows: number, dx: number, dy: number, lit: string) {
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = x + c * dx;
      const wy = y + r * dy;
      rr(g, wx, wy, 7, 8, '#4a3b30');
      rr(g, wx + 1, wy + 1, 5, 6, lit);
      rr(g, wx + 1, wy + 1, 2, 2, '#ffffff');
    }
  }
}

function drawBuilding(b: Building): HTMLCanvasElement {
  const { w, h } = b.art;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d')!;
  if (b.kind === 'office') {
    rr(g, 4, 14, w - 8, h - 14, '#8fa3b8');
    rr(g, 4, 14, w - 8, 4, '#72869c');
    rr(g, 0, 8, w, 8, '#4c5a6e');
    rr(g, 0, 8, w, 2, '#64758c');
    rr(g, 26, 0, 14, 8, '#4c5a6e'); // rooftop box
    windows(g, 10, 22, 4, 2, 13, 14, '#bfe3f2');
    rr(g, 27, h - 16, 12, 16, '#3d4a5c');
    rr(g, 29, h - 14, 8, 10, '#9fd0e8');
    rr(g, 22, h - 20, 22, 4, '#e9c374'); // sign band
  } else if (b.kind === 'library') {
    rr(g, 4, 20, w - 8, h - 20, '#e8dcc0');
    // roof (stepped triangle)
    for (let i = 0; i < 10; i++) {
      rr(g, 2 + i * 3, 18 - i * 2, w - 4 - i * 6, 2, i % 2 ? '#7a4a3a' : '#8a5644');
    }
    rr(g, 30, 2, 8, 6, '#8a5644');
    windows(g, 10, 30, 2, 1, 13, 14, '#ffe9b0');
    windows(g, w - 30, 30, 2, 1, 13, 14, '#ffe9b0');
    rr(g, 28, h - 18, 12, 18, '#6b4630');
    rr(g, 30, h - 16, 8, 8, '#cfe8f5');
    rr(g, 24, 24, 20, 5, '#5e7a52'); // sign band
  } else if (b.kind === 'cafe') {
    rr(g, 4, 18, w - 8, h - 18, '#f3e3c8');
    for (let i = 0; i < 8; i++) {
      rr(g, 2 + i * 4, 16 - i * 2, w - 4 - i * 8, 2, i % 2 ? '#b5563c' : '#c96a4a');
    }
    // awning stripes
    for (let x = 8; x < w - 8; x += 6) {
      rr(g, x, 30, 3, 6, '#e04b3a');
      rr(g, x + 3, 30, 3, 6, '#fff6e8');
    }
    rr(g, 10, 38, 18, 12, '#4a3b30');
    rr(g, 11, 39, 16, 10, '#bfe3f2');
    rr(g, w - 28, 38, 18, 12, '#4a3b30');
    rr(g, w - 27, 39, 16, 10, '#bfe3f2');
    rr(g, 30, h - 16, 10, 16, '#7a4a2b');
    rr(g, 32, h - 14, 6, 7, '#ffe9b0');
    // cup sign
    rr(g, 30, 20, 10, 7, '#ffffff');
    rr(g, 40, 22, 3, 3, '#ffffff');
    rr(g, 31, 21, 8, 2, '#8a5a36');
  } else if (b.kind === 'shop') {
    rr(g, 3, 16, w - 6, h - 16, '#f7ead2');
    rr(g, 0, 10, w, 8, '#3f7a8c');
    rr(g, 0, 10, w, 2, '#5498ac');
    rr(g, 18, 2, 22, 9, '#fff6e8'); // sign board
    rr(g, 20, 4, 18, 2, '#e04b3a');
    rr(g, 20, 7, 12, 2, '#3f7a8c');
    for (let x = 6; x < w - 6; x += 6) {
      rr(g, x, 24, 3, 5, '#3f7a8c');
      rr(g, x + 3, 24, 3, 5, '#fff6e8');
    }
    rr(g, 8, 32, 16, 12, '#4a3b30');
    rr(g, 9, 33, 14, 10, '#ffe9b0');
    rr(g, 34, h - 16, 11, 16, '#5e7a52');
    rr(g, 36, h - 14, 7, 7, '#cfe8f5');
  } else { // houses
    const wall = b.kind === 'house' ? '#f6e7ce' : '#e3ecf5';
    const roof = b.kind === 'house' ? '#c96a4a' : '#5e7a9c';
    const roof2 = b.kind === 'house' ? '#b5563c' : '#4c688a';
    rr(g, 4, 20, w - 8, h - 20, wall);
    for (let i = 0; i < 9; i++) {
      rr(g, 1 + i * 3, 18 - i * 2, w - 2 - i * 6, 2, i % 2 ? roof2 : roof);
    }
    rr(g, w - 16, 4, 6, 10, '#a89880'); // chimney
    windows(g, 9, 28, 1, 1, 13, 14, '#ffe9b0');
    windows(g, w - 16, 28, 1, 1, 13, 14, '#ffe9b0');
    rr(g, 22, h - 16, 11, 16, '#7a4a2b');
    rr(g, 24, h - 14, 7, 7, '#cfe8f5');
    rr(g, 31, h - 8, 2, 2, '#e9c374');
  }
  return cv;
}

function drawTree(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
  const w = Math.round(22 * s);
  const h = Math.round(26 * s);
  rr(g, x - 2, y - 6, 4, 6, '#7a4a2b');
  rr(g, x - 2, y - 6, 1, 6, '#5e3820');
  const cx = x;
  const cy = y - 6 - h / 2;
  const blob = (bx: number, by: number, bw: number, bh: number, c: string) => {
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(bx, by, bw / 2, bh / 2, 0, 0, Math.PI * 2);
    g.fill();
  };
  blob(cx, cy, w, h, '#3f7d33');
  blob(cx - w * 0.22, cy - h * 0.14, w * 0.66, h * 0.66, '#4e9640');
  blob(cx + w * 0.2, cy - h * 0.2, w * 0.55, h * 0.55, '#5cab4b');
  blob(cx - w * 0.28, cy - h * 0.3, w * 0.3, h * 0.3, '#74c25e');
  // fruit dots
  rr(g, cx - 5, cy + 2, 2, 2, '#e04b3a');
  rr(g, cx + 4, cy - 3, 2, 2, '#e04b3a');
  rr(g, cx + 1, cy + 5, 2, 2, '#f28b6d');
}

function drawFountain(g: CanvasRenderingContext2D, t: number) {
  const cx = 160;
  const cy = 126;
  g.fillStyle = 'rgba(0,0,0,0.15)';
  g.beginPath();
  g.ellipse(cx, cy + 9, 17, 5, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#b8c4cc';
  g.beginPath();
  g.ellipse(cx, cy + 6, 17, 7, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#7ec8e8';
  g.beginPath();
  g.ellipse(cx, cy + 5, 14, 5.5, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#a8dcf5';
  g.beginPath();
  g.ellipse(cx - 3, cy + 4, 7, 2.5, 0, 0, Math.PI * 2);
  g.fill();
  rr(g, cx - 2, cy - 8, 4, 12, '#9fb2bc');
  rr(g, cx - 5, cy - 10, 10, 3, '#b8c4cc');
  // animated water drops
  for (let i = 0; i < 6; i++) {
    const ph = (t * 1.4 + i / 6) % 1;
    const ang = (i / 6) * Math.PI * 2;
    const dx = Math.cos(ang) * 8 * ph;
    const dy = -10 + 14 * ph * ph;
    rr(g, Math.round(cx + dx), Math.round(cy + dy), 1, 2, '#cfeeff');
  }
}

interface Sim {
  residents: Resident[];
  particles: Particle[];
  bank: number; // progress toward next resident
  total: number; // lifetime 覇気ポイント
  day: number;
  phase: number; // 0..1 day cycle
  libraryBuilt: boolean;
  nextId: number;
  clouds: { x: number; y: number; s: number; v: number }[];
  dirty: boolean;
}

function growthCost(pop: number) {
  return 240 + 60 * Math.max(0, pop - 4);
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function makeResident(id: number, usedNames: Set<string>, x: number, y: number): Resident {
  const free = NAMES.filter((n) => !usedNames.has(n));
  const name = free.length ? pick(free) : `${pick(NAMES)}${Math.floor(Math.random() * 90 + 10)}`;
  return {
    id, name, x, y, tx: x, ty: y,
    state: 'idle', wait: Math.random() * 2,
    speed: 15 + Math.random() * 8,
    dir: 'down', flip: false, animT: Math.random() * 10,
    energy: 40,
    hair: Math.floor(Math.random() * HAIR.length),
    skin: Math.floor(Math.random() * SKIN.length),
    clothes: Math.floor(Math.random() * CLOTHES.length),
    pants: Math.floor(Math.random() * PANTS.length),
    style: Math.floor(Math.random() * 4),
    bubble: '', bubbleT: 0, boostT: 0, cooldown: 0,
    stuckT: 0, lastX: x, lastY: y,
  };
}

function freshSim(): Sim {
  const used = new Set<string>();
  const spots: [number, number][] = [[130, 138], [192, 140], [160, 152], [118, 118]];
  const residents = spots.map(([x, y], i) => {
    const r = makeResident(i + 1, used, x, y);
    used.add(r.name);
    return r;
  });
  return {
    residents, particles: [], bank: 0, total: 0, day: 1, phase: 0.18,
    libraryBuilt: false, nextId: residents.length + 1,
    clouds: [0, 1, 2, 3].map((i) => ({
      x: i * 90 + 20, y: 8 + (i % 3) * 14, s: 0.8 + (i % 2) * 0.5, v: 2.2 + i * 0.5,
    })),
    dirty: false,
  };
}

function loadSim(): Sim {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return freshSim();
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (data.v !== 1 || !Array.isArray(data.residents)) return freshSim();
    const sim = freshSim();
    const saved = (data.residents as Record<string, unknown>[]).slice(0, POP_CAP);
    if (saved.length === 0) return freshSim();
    sim.residents = saved.map((s, i) => {
      const r = makeResident(i + 1, new Set(), 160, 150);
      const num = (v: unknown, lo: number, hi: number, d: number) =>
        typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
      r.name = typeof s.name === 'string' ? s.name.slice(0, 8) : r.name;
      r.x = num(s.x, 8, W - 8, 160);
      r.y = num(s.y, 40, H - 6, 150);
      r.tx = r.x; r.ty = r.y;
      r.energy = num(s.energy, 0, 100, 40);
      r.hair = Math.floor(num(s.hair, 0, HAIR.length - 1, 0));
      r.skin = Math.floor(num(s.skin, 0, SKIN.length - 1, 0));
      r.clothes = Math.floor(num(s.clothes, 0, CLOTHES.length - 1, 0));
      r.pants = Math.floor(num(s.pants, 0, PANTS.length - 1, 0));
      r.style = Math.floor(num(s.style, 0, 3, 0));
      return r;
    });
    sim.nextId = sim.residents.length + 1;
    const num = (v: unknown, d: number) =>
      typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d;
    sim.bank = num(data.bank, 0);
    sim.total = num(data.total, 0);
    sim.day = Math.max(1, Math.floor(num(data.day, 1)));
    sim.phase = num(data.phase, 0.18) % 1;
    sim.libraryBuilt = data.libraryBuilt === true || sim.residents.length >= LIBRARY_POP;
    return sim;
  } catch {
    return freshSim();
  }
}

function saveSim(sim: Sim) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      v: 1,
      residents: sim.residents.map((r) => ({
        name: r.name, x: Math.round(r.x), y: Math.round(r.y), energy: Math.round(r.energy),
        hair: r.hair, skin: r.skin, clothes: r.clothes, pants: r.pants, style: r.style,
      })),
      bank: Math.round(sim.bank), total: Math.round(sim.total),
      day: sim.day, phase: sim.phase, libraryBuilt: sim.libraryBuilt,
    }));
    sim.dirty = false;
  } catch {
    // storage unavailable: keep playing in memory
  }
}

function tintFor(phase: number): string | null {
  const stops: [number, [number, number, number, number]][] = [
    [0, [255, 170, 90, 0.13]],
    [0.14, [255, 190, 110, 0]],
    [0.45, [255, 160, 80, 0]],
    [0.58, [255, 120, 60, 0.17]],
    [0.72, [24, 34, 96, 0.34]],
    [0.93, [24, 34, 96, 0.34]],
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

export default function Town() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<Sim | null>(null);
  const toastTimer = useRef<number>(0);
  const [hud, setHud] = useState({ pop: 4, total: 0, day: 1, progress: 0, library: false });
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 4200);
  };
  const toastRef = useRef(showToast);
  toastRef.current = showToast;

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d')!;
    const sim = loadSim();
    simRef.current = sim;

    const off = document.createElement('canvas');
    off.width = W;
    off.height = H;
    const g = off.getContext('2d')!;
    let ground = drawGround(sim.libraryBuilt);
    const buildingArt = new Map<string, HTMLCanvasElement>();
    for (const b of BUILDINGS) buildingArt.set(b.kind, drawBuilding(b));

    let scale = 2; // device px per logical px
    let cssW = W * 2;
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const availW = Math.min(wrap.clientWidth, 960);
      const availH = Math.min(window.innerHeight * 0.72, 680);
      scale = Math.max(1, Math.floor(Math.min((availW * dpr) / W, (availH * dpr) / H)));
      canvas.width = W * scale;
      canvas.height = H * scale;
      cssW = (W * scale) / dpr;
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${(H * scale) / dpr}px`;
      ctx.imageSmoothingEnabled = false;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const footprints = (): Rect[] => {
      const list: Rect[] = [FOUNTAIN];
      for (const b of BUILDINGS) {
        if (b.locked && !sim.libraryBuilt) continue;
        list.push(b.foot);
      }
      for (const t of TREES) list.push({ x: t.x - 3, y: t.y - 3, w: 6, h: 4 });
      return list;
    };

    const blocked = (x: number, y: number) => {
      if (x < 8 || x > W - 8 || y < 34 || y > H - 5) return true;
      for (const f of footprints()) {
        if (x > f.x - 3 && x < f.x + f.w + 3 && y > f.y - 2 && y < f.y + f.h + 3) return true;
      }
      return false;
    };

    const destinations = (): { x: number; y: number }[] => {
      const pts = BUILDINGS
        .filter((b) => !b.locked || sim.libraryBuilt)
        .map((b) => b.door);
      pts.push(
        { x: 118, y: 132 }, { x: 202, y: 132 }, { x: 160, y: 104 }, { x: 160, y: 158 },
        { x: 130, y: 112 }, { x: 190, y: 150 }, { x: 274, y: 132 }, { x: 262, y: 118 },
        { x: 292, y: 126 }, { x: 100, y: 132 }, { x: 220, y: 132 },
      );
      return pts;
    };

    const pickTarget = (r: Resident) => {
      if (Math.random() < 0.72) {
        const pts = destinations().filter(
          (p) => Math.hypot(p.x - r.x, p.y - r.y) > 18,
        );
        const p = pick(pts.length ? pts : destinations());
        r.tx = p.x + (Math.random() * 14 - 7);
        r.ty = p.y + (Math.random() * 8 - 4);
      } else {
        for (let i = 0; i < 12; i++) {
          const x = 12 + Math.random() * (W - 24);
          const y = 66 + Math.random() * (H - 74);
          if (!blocked(x, y)) { r.tx = x; r.ty = y; break; }
        }
      }
      if (blocked(r.tx, r.ty)) { r.tx = 160; r.ty = 156; }
      r.state = 'walk';
      r.stuckT = 0;
      r.lastX = r.x;
      r.lastY = r.y;
    };

    const sparkle = (x: number, y: number, n: number) => {
      for (let i = 0; i < n; i++) {
        const ang = Math.random() * Math.PI * 2;
        const sp = 8 + Math.random() * 22;
        sim.particles.push({
          x, y,
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp - 14,
          life: 0, maxLife: 0.55 + Math.random() * 0.5,
          color: pick(['#ffd94d', '#ffb84d', '#fff3b0', '#ff9d5c']),
          size: Math.random() > 0.5 ? 2 : 1,
        });
      }
    };

    const gainEnergy = (r: Resident, amount: number) => {
      const before = r.energy;
      r.energy = Math.min(100, r.energy + amount);
      const gained = r.energy - before;
      if (gained > 0 && sim.residents.length < POP_CAP) {
        sim.bank += gained;
        sim.total += gained;
        sim.dirty = true;
      } else if (gained > 0) {
        sim.total += gained;
        sim.dirty = true;
      }
      const lvBefore = Math.floor(before / 25);
      const lvAfter = Math.floor(r.energy / 25);
      if (lvAfter > lvBefore && r.energy >= 50) {
        r.bubble = '覇気レベルアップ！';
        r.bubbleT = 2.2;
        sparkle(r.x, r.y - 12, 14);
      }
    };

    const boost = (r: Resident) => {
      if (r.cooldown > 0) return;
      r.cooldown = 0.4;
      r.boostT = 1.2;
      gainEnergy(r, 15);
      sparkle(r.x, r.y - 10, 12);
      if (!r.bubble || r.bubbleT < 0.4) {
        r.bubble = pick(THANKS);
        r.bubbleT = 1.6;
      }
    };
    (sim as Sim & { boost?: (r: Resident) => void }).boost = boost;

    const arriveResident = () => {
      const used = new Set(sim.residents.map((r) => r.name));
      const r = makeResident(sim.nextId++, used, 160, H - 4);
      r.tx = 160;
      r.ty = 156;
      r.state = 'walk';
      sim.residents.push(r);
      sparkle(160, H - 14, 16);
      toastRef.current(`${r.name}さんが引っ越してきた！ 人口${sim.residents.length}人`);
      if (!sim.libraryBuilt && sim.residents.length >= LIBRARY_POP) {
        sim.libraryBuilt = true;
        ground = drawGround(true);
        window.setTimeout(() => toastRef.current('図書館が建った！'), 4400);
      }
      sim.dirty = true;
    };

    const update = (dt: number, t: number) => {
      // day cycle
      sim.phase += dt / DAY_SECONDS;
      if (sim.phase >= 1) {
        sim.phase -= 1;
        sim.day += 1;
        sim.dirty = true;
      }
      for (const c of sim.clouds) {
        c.x += c.v * dt;
        if (c.x > W + 40) c.x = -40;
      }
      // growth
      while (sim.residents.length < POP_CAP && sim.bank >= growthCost(sim.residents.length)) {
        sim.bank -= growthCost(sim.residents.length);
        arriveResident();
      }
      if (sim.residents.length >= POP_CAP) sim.bank = 0;

      const allFull = sim.residents.every((r) => r.energy >= 99.5);
      for (const r of sim.residents) {
        r.cooldown = Math.max(0, r.cooldown - dt);
        r.boostT = Math.max(0, r.boostT - dt);
        r.bubbleT = Math.max(0, r.bubbleT - dt);
        // idle energy
        if (allFull && r.energy > 65) {
          r.energy = Math.max(65, r.energy - dt * 1.2);
        } else {
          gainEnergy(r, dt * 0.5);
        }
        // aura sparkles at high energy
        if (r.energy >= 85 && Math.random() < dt * 1.6) {
          sparkle(r.x + (Math.random() * 10 - 5), r.y - 4 - Math.random() * 10, 1);
        }
        if (r.state === 'idle') {
          r.wait -= dt;
          if (r.wait <= 0) pickTarget(r);
          if (Math.random() < dt * 0.045 && r.bubbleT <= 0) {
            r.bubble = pick(PHRASES);
            r.bubbleT = 2.6;
          }
        } else {
          const dx = r.tx - r.x;
          const dy = r.ty - r.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 2.5) {
            r.state = 'idle';
            r.wait = 0.8 + Math.random() * 2.6;
            if (Math.random() < 0.4) {
              r.bubble = pick(PHRASES);
              r.bubbleT = 2.6;
            }
          } else {
            const vx = (dx / dist) * r.speed * dt;
            const vy = (dy / dist) * r.speed * dt;
            if (!blocked(r.x + vx, r.y)) r.x += vx;
            if (!blocked(r.x, r.y + vy)) r.y += vy;
            if (Math.abs(dx) > Math.abs(dy) * 1.15) {
              r.dir = 'side';
              r.flip = dx < 0;
            } else if (Math.abs(dy) > Math.abs(dx) * 0.7) {
              r.dir = dy < 0 ? 'up' : 'down';
              r.flip = false;
            }
            r.animT += dt;
            r.stuckT += dt;
            if (r.stuckT > 0.7) {
              if (Math.hypot(r.x - r.lastX, r.y - r.lastY) < 1.2) {
                pickTarget(r);
              }
              r.stuckT = 0;
              r.lastX = r.x;
              r.lastY = r.y;
            }
          }
        }
      }
      // particles
      for (const p of sim.particles) {
        p.life += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 26 * dt;
      }
      sim.particles = sim.particles.filter((p) => p.life < p.maxLife);
      void t;
    };

    const draw = (t: number) => {
      g.imageSmoothingEnabled = false;
      g.drawImage(ground, 0, 0);
      // construction sign for library lot
      if (!sim.libraryBuilt) {
        rr(g, 156, 52, 2, 10, '#7a4a2b');
        rr(g, 146, 44, 22, 10, '#fff6e8');
        rr(g, 148, 46, 18, 2, '#b5563c');
        rr(g, 148, 50, 12, 2, '#8a7a5e');
      }
      // park bench
      const bench = (x: number, y: number) => {
        rr(g, x - 8, y - 5, 16, 2, '#a06a3c');
        rr(g, x - 8, y - 2, 16, 2, '#8a5a30');
        rr(g, x - 7, y, 2, 3, '#5e4630');
        rr(g, x + 5, y, 2, 3, '#5e4630');
      };

      type Ent = { base: number; draw: () => void };
      const ents: Ent[] = [];
      for (const b of BUILDINGS) {
        if (b.locked && !sim.libraryBuilt) continue;
        const art = buildingArt.get(b.kind)!;
        ents.push({
          base: b.foot.y + b.foot.h,
          draw: () => {
            g.fillStyle = 'rgba(0,0,0,0.14)';
            g.beginPath();
            g.ellipse(b.art.x + b.art.w / 2, b.foot.y + b.foot.h + 1, b.art.w / 2 - 2, 4, 0, 0, Math.PI * 2);
            g.fill();
            g.drawImage(art, b.art.x, b.art.y);
          },
        });
      }
      ents.push({ base: FOUNTAIN.y + FOUNTAIN.h, draw: () => drawFountain(g, t) });
      for (const tr of TREES) {
        ents.push({
          base: tr.y,
          draw: () => {
            g.fillStyle = 'rgba(0,0,0,0.16)';
            g.beginPath();
            g.ellipse(tr.x, tr.y + 1, 9 * tr.s, 3, 0, 0, Math.PI * 2);
            g.fill();
            drawTree(g, tr.x, tr.y, tr.s);
          },
        });
      }
      ents.push({ base: 134, draw: () => bench(274, 130) });
      ents.push({ base: 118, draw: () => bench(122, 114) });
      ents.push({ base: 118, draw: () => bench(198, 114) });
      for (const lamp of LAMPS) {
        ents.push({
          base: lamp.y,
          draw: () => {
            rr(g, lamp.x - 1, lamp.y - 16, 2, 16, '#4c5a6e');
            rr(g, lamp.x - 2, lamp.y - 20, 5, 5, '#ffe9a0');
            rr(g, lamp.x - 3, lamp.y - 21, 7, 2, '#4c5a6e');
          },
        });
      }
      for (const r of sim.residents) {
        ents.push({
          base: r.y,
          draw: () => {
            // shadow
            g.fillStyle = 'rgba(0,0,0,0.2)';
            g.beginPath();
            g.ellipse(Math.round(r.x), Math.round(r.y) + 1, 5, 2, 0, 0, Math.PI * 2);
            g.fill();
            const walking = r.state === 'walk';
            const frame = walking ? (Math.floor(r.animT * 6) % 2 === 0 ? 1 : 2) : 0;
            const bob = walking && frame === 2 ? -1 : 0;
            const spr = getSprite(r, r.dir, frame);
            const dx = Math.round(r.x) - 6;
            const dy = Math.round(r.y) - 16 + bob;
            if (r.boostT > 0) {
              g.strokeStyle = `rgba(255,190,60,${(r.boostT / 1.2) * 0.85})`;
              g.lineWidth = 1;
              g.beginPath();
              g.ellipse(Math.round(r.x), Math.round(r.y) - 7, 9 - r.boostT * 2, 11 - r.boostT * 2, 0, 0, Math.PI * 2);
              g.stroke();
            }
            if (r.flip) {
              g.save();
              g.translate(dx + 12, dy);
              g.scale(-1, 1);
              g.drawImage(spr, 0, 0);
              g.restore();
            } else {
              g.drawImage(spr, dx, dy);
            }
            // energy bar while boosted
            if (r.boostT > 0) {
              const bx = Math.round(r.x) - 7;
              const by = Math.round(r.y) - 21;
              rr(g, bx, by, 14, 3, 'rgba(40,30,20,0.75)');
              rr(g, bx + 1, by + 1, Math.round(12 * (r.energy / 100)), 1, '#ffd94d');
            }
          },
        });
      }
      ents.sort((a, b) => a.base - b.base);
      for (const e of ents) e.draw();

      // particles
      for (const p of sim.particles) {
        const a = 1 - p.life / p.maxLife;
        g.globalAlpha = a;
        rr(g, Math.round(p.x), Math.round(p.y), p.size, p.size, p.color);
      }
      g.globalAlpha = 1;

      // clouds
      for (const c of sim.clouds) {
        g.fillStyle = 'rgba(255,255,255,0.75)';
        const cw = 34 * c.s;
        g.beginPath();
        g.ellipse(c.x, c.y, cw / 2, 5 * c.s, 0, 0, Math.PI * 2);
        g.ellipse(c.x - cw * 0.25, c.y + 2, cw / 3, 4 * c.s, 0, 0, Math.PI * 2);
        g.ellipse(c.x + cw * 0.25, c.y + 2, cw / 3, 4 * c.s, 0, 0, Math.PI * 2);
        g.fill();
      }

      // day tint
      const tint = tintFor(sim.phase);
      if (tint) {
        g.fillStyle = tint;
        g.fillRect(0, 0, W, H);
      }
      // lamp glow at night
      if (sim.phase > 0.66 && sim.phase < 0.97) {
        for (const lamp of LAMPS) {
          const grad = g.createRadialGradient(lamp.x, lamp.y - 18, 1, lamp.x, lamp.y - 18, 17);
          grad.addColorStop(0, 'rgba(255,220,130,0.5)');
          grad.addColorStop(1, 'rgba(255,220,130,0)');
          g.fillStyle = grad;
          g.beginPath();
          g.arc(lamp.x, lamp.y - 18, 17, 0, Math.PI * 2);
          g.fill();
        }
      }

      // blit to display
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, 0, 0, canvas.width, canvas.height);

      // speech bubbles in display space (crisp text)
      const dpr = window.devicePixelRatio || 1;
      const unit = scale / dpr; // css px per logical px
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const r of sim.residents) {
        if (r.bubbleT <= 0 || !r.bubble) continue;
        const tw = ctx.measureText(r.bubble).width;
        const bw = tw + 12;
        const bh = 18;
        let bx = r.x * unit - bw / 2;
        bx = Math.max(2, Math.min(cssW - bw - 2, bx));
        const by = Math.max(2, (r.y - 30) * unit - bh);
        ctx.fillStyle = 'rgba(255,252,244,0.96)';
        ctx.strokeStyle = 'rgba(90,70,50,0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 6);
        ctx.fill();
        ctx.stroke();
        // tail
        ctx.beginPath();
        const tailX = Math.max(bx + 8, Math.min(bx + bw - 8, r.x * unit));
        ctx.moveTo(tailX - 3, by + bh - 1);
        ctx.lineTo(tailX + 3, by + bh - 1);
        ctx.lineTo(tailX, by + bh + 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#43352a';
        ctx.fillText(r.bubble, bx + bw / 2, by + 13);
      }
      ctx.restore();
    };

    const onPointer = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const lx = ((e.clientX - rect.left) / rect.width) * W;
      const ly = ((e.clientY - rect.top) / rect.height) * H;
      const sorted = [...sim.residents].sort((a, b) => b.y - a.y);
      for (const r of sorted) {
        if (Math.abs(lx - r.x) <= 9 && ly >= r.y - 20 && ly <= r.y + 3) {
          boost(r);
          return;
        }
      }
      sparkle(lx, ly, 5);
    };
    canvas.addEventListener('pointerdown', onPointer);

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let saveT = 0;
    let lastHud = '';
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const elapsed = Math.min(100, now - last);
      last = now;
      if (document.hidden) return;
      acc += elapsed / 1000;
      const step = 1 / 60;
      let n = 0;
      while (acc >= step && n < 6) {
        update(step, now / 1000);
        acc -= step;
        n++;
      }
      if (n === 6) acc = 0;
      draw(now / 1000);
      saveT += elapsed / 1000;
      if (saveT > 5) {
        saveT = 0;
        if (sim.dirty) saveSim(sim);
      }
      const pop = sim.residents.length;
      const progress = pop >= POP_CAP ? 1 : sim.bank / growthCost(pop);
      const hudKey = `${pop}|${Math.floor(sim.total)}|${sim.day}|${Math.round(progress * 50)}|${sim.libraryBuilt}`;
      if (hudKey !== lastHud) {
        lastHud = hudKey;
        setHud({ pop, total: Math.floor(sim.total), day: sim.day, progress, library: sim.libraryBuilt });
      }
    };
    raf = requestAnimationFrame(loop);

    const onHide = () => saveSim(sim);
    window.addEventListener('pagehide', onHide);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('pagehide', onHide);
      saveSim(sim);
    };
  }, []);

  const cheer = () => {
    const sim = simRef.current as (Sim & { boost?: (r: Resident) => void }) | null;
    if (!sim || !sim.boost || sim.residents.length === 0) return;
    const target = [...sim.residents].sort((a, b) => a.energy - b.energy)[0];
    sim.boost(target);
  };

  const reset = () => {
    if (!window.confirm('町を最初から作り直す？ 住民とポイントはリセットされるよ。')) return;
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // ignore
    }
    window.location.reload();
  };

  return (
    <div className={styles.game}>
      <div className={styles.hud}>
        <div className={styles.stat}>
          <span className={styles.statLabel}>人口</span>
          <strong>{hud.pop}人</strong>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>覇気ポイント</span>
          <strong>{hud.total.toLocaleString()}</strong>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>町の日数</span>
          <strong>{hud.day}日目</strong>
        </div>
        <div className={styles.progressWrap}>
          <span className={styles.statLabel}>
            {hud.pop >= POP_CAP ? '人口MAX！' : '次の住民まで'}
          </span>
          <div className={styles.progress}>
            <div
              className={styles.progressFill}
              style={{ width: `${Math.min(100, hud.progress * 100)}%` }}
            />
          </div>
        </div>
      </div>
      <div ref={wrapRef} className={styles.stageWrap}>
        <canvas ref={canvasRef} className={styles.canvas} aria-label="覇気タウンの町" />
        {toast && <div className={styles.toast}>{toast}</div>}
      </div>
      <div className={styles.controls}>
        <button type="button" className={styles.cheer} onClick={cheer}>
          応援する
        </button>
        <p className={styles.help}>
          住民をタップすると覇気を送れるよ。覇気がたまると新しい住民が引っ越してきて、
          {hud.library ? '町はどんどんにぎやかに。' : '人口9人で図書館が建つ。'}
          ほっといても少しずつ育つ町。
        </p>
        <button type="button" className={styles.reset} onClick={reset}>
          最初から
        </button>
      </div>
    </div>
  );
}
