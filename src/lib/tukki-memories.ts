import { ACORN_SPOTS } from './tukki-play';
import type { Life } from './tukki-life';

// おもいで帳。集めなくても何も困らない、散歩のおまけ。
// 記録はこのブラウザの中だけに置く（名前などの個人情報は扱わない）。

/** 池の中心。草原の外にあるので、岸の近くまで来たら「池のほとり」とみなす */
export const POND = { x: -84, z: -16 };
export const POND_VIEW = { x: -52, z: -12 };
export const PICNIC = { x: 13, z: 8 };
export const SIGN = { x: -4.8, z: -4 };

export interface Memory { id: string; icon: string; title: string; hint: string }

const FRIENDS: [string, string][] = [['green', 'みどり'], ['lime', 'こうじ'], ['orange', 'オレンジ'], ['pink', 'えかき'], ['purple', 'むらさき'], ['tan', 'コック'], ['white', 'しんし'], ['yellow', 'きいろ']];

export const MEMORIES: Memory[] = [
  ...FRIENDS.map(([id, name]) => ({ id: `greet-${id}`, icon: '💬', title: `${name}とあいさつ`, hint: `${name}を見つけて声をかけよう` })),
  { id: 'bench', icon: '🪑', title: 'ベンチでひと休み', hint: '広場のベンチに座ってみよう' },
  { id: 'grass', icon: '🌿', title: '草の上でごろり', hint: '好きな場所でひと休み' },
  { id: 'sign', icon: '🪧', title: '看板を読んだ', hint: '広場の看板のそばへ' },
  { id: 'picnic', icon: '🧺', title: 'ピクニック気分', hint: '東のしきものを探そう' },
  { id: 'pond', icon: '💧', title: '池のほとり', hint: '西のはしまで歩いてみよう' },
  { id: 'sunset', icon: '🌇', title: '夕やけを見た', hint: '夕方の草原で' },
  { id: 'stars', icon: '🌙', title: '星空の下でひと休み', hint: '夜にひと休みしてみよう' },
  { id: 'photo', icon: '📷', title: '写真を撮った', hint: '写真モードで1枚' },
  { id: 'goal', icon: '⚽', title: 'はじめてのゴール', hint: '北のあそび場でボールあそび' },
  { id: 'acorns', icon: '🌰', title: `どんぐり${ACORN_SPOTS.length}こ`, hint: '木の根もとを探してみよう' },
];

const near = (a: { x: number; z: number }, b: { x: number; z: number }, distance: number) => Math.hypot(a.x - b.x, a.z - b.z) < distance;

/** いまの暮らしの様子から、新しく増えたおもいでの id を返す */
export function newMemories(life: Life, earned: ReadonlySet<string>): string[] {
  const player = life.actors[0];
  const done: Record<string, boolean> = {
    bench: life.resting && life.restBench !== null,
    grass: life.resting && life.restBench === null,
    sign: near(player, SIGN, 3.6),
    picnic: near(player, PICNIC, 4.5),
    pond: near(player, POND, 38),
    sunset: life.moment === 'evening',
    stars: life.moment === 'night' && life.resting,
    photo: life.photos > 0,
    goal: life.play.goals > 0,
    acorns: life.play.acornCount >= ACORN_SPOTS.length,
  };
  FRIENDS.forEach(([id], i) => { done[`greet-${id}`] = life.greeted[i + 1]; });
  return MEMORIES.filter((memory) => done[memory.id] && !earned.has(memory.id)).map((memory) => memory.id);
}

const STORAGE_KEY = 'tukki-memories-v1';
export function loadMemories(): Set<string> {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');
    const known = new Set(MEMORIES.map((memory) => memory.id));
    return new Set(Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string' && known.has(id)) : []);
  } catch { return new Set(); }
}
export function saveMemories(earned: ReadonlySet<string>) {
  // 保存できない環境（プライベートブラウズ等）でも遊べるようにする
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...earned])); } catch { /* 記録なしで続ける */ }
}
