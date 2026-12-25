import { WORLD_RADIUS, TREE_SPOTS, groundHeight } from './tukki-game';
import { createWalkNavigator, RESIDENT_WALKS } from './tukki-walk';
import { createPlay, stepPlay, collectAcorns, GOAL_POSTS, type Play, type PlayEvent } from './tukki-play';
import type { Moment } from './tukki-sky';
import type { TukkiColor } from '@/components/TukkiModel';

type Lines = Partial<Record<Moment, string>>;
export const RESIDENTS: { color: TukkiColor; name: string; greetings: string[]; moments: Lines }[] = [
  { color: 'blue', name: 'ツッキーくん', greetings: [], moments: {} },
  { color: 'green', name: 'みどり', greetings: ['いい風だね。今日はゆっくり歩こう。', '木陰で深呼吸すると、気持ちいいよ。', '葉っぱの音、聞こえる？ さらさらって。'],
    moments: { morning: 'おはよう。朝の空気は、ひんやりしておいしいね。', evening: '夕やけで、木の影が長くなってきたよ。', night: 'ホタルが出てきたね。そっと見ていよう。' } },
  { color: 'lime', name: 'こうじ', greetings: ['小さなおうち、気に入ってくれた？', '今日はお仕事もひと休み。', '北のあそび場のゴールは、ぼくが作ったんだ。'],
    moments: { morning: 'おはよう！ 今日もご安全に。', evening: 'そろそろ明かりをつける時間だね。', night: '街灯、ちゃんと光ってるかな。見回り中だよ。' } },
  { color: 'orange', name: 'オレンジ', greetings: ['やっほー！ 一緒にお散歩しよう。', '会えてうれしいな。いい一日になりそう！', '北のあそび場で、ボールをけってみた？'],
    moments: { morning: 'おっはよー！ 今日も元気にいこう！', evening: '夕やけ、ぼくの色みたいでしょ！', night: 'こんばんは！ 夜のお散歩もわくわくするね。' } },
  { color: 'pink', name: 'えかき', greetings: ['この景色を絵にしてみようかな。', 'お花も空も、今日はきれいな色だね。', '木の根もとに、どんぐりが落ちていたよ。'],
    moments: { morning: '朝の光は、やさしい色をしているね。', evening: '夕やけの色、絵の具でうまく出せるかな。', night: '夜空の青は、何色を混ぜたらいいんだろう。' } },
  { color: 'purple', name: 'むらさき', greetings: ['雲を見ていると、時間を忘れちゃうね。', '急がなくて大丈夫。のんびりいこう。', 'ベンチに座ると、空が広く見えるよ。'],
    moments: { morning: 'ふわあ…おはよう。まだ少しねむいな。', evening: '空がむらさき色になる時間が、いちばん好き。', night: '星を数えていたら、眠くなってきちゃった。' } },
  { color: 'tan', name: 'コック', greetings: ['お散歩のあとに、お茶はいかが？', '今日はピクニック日和だね。', '東のしきものに、バスケットを置いてあるよ。'],
    moments: { morning: 'おはよう。朝ごはんは、ちゃんと食べた？', evening: '夕ごはんは、あたたかいスープにしようかな。', night: '夜食は、ほどほどにね。' } },
  { color: 'white', name: 'しんし', greetings: ['ごきげんよう。素敵な一日ですね。', 'ベンチでひと休みするのもよいものです。', '西の池のほとりは、風が心地よいですよ。'],
    moments: { morning: 'おはようございます。清々しい朝ですね。', evening: '美しい夕暮れですね。しばし眺めていましょう。', night: 'こんばんは。月の美しい夜ですね。' } },
  { color: 'yellow', name: 'きいろ', greetings: ['あのお花、かわいいね！', '今日は何もしない日でもいいんだよ。', 'どんぐり、ぜんぶで10こあるんだって！'],
    moments: { morning: 'おはよう！ お花も目をさましたよ。', evening: 'もうすぐ一番星が見えるかな？', night: 'お月さま、ツッキーくんのお腹の形にそっくり！' } },
];
const SNOW_LINES = ['雪だね。あったかくして過ごそう。', '雪がちらちら。草原が静かだね。'];
export const HOMES = [{ x: -12, z: -17, color: '#e6a18a' }, { x: 12, z: -17, color: '#a4bc9a' }, { x: -18, z: 10, color: '#c6afd8' }];
export const BENCHES = [{ x: -4, z: 4 }, { x: 4, z: 4 }];
/** えかきが絵を描く場所。散歩道の立ち止まる地点の、すぐ前に置く */
const PAINTING_STOP = RESIDENT_WALKS[4][1];
export const EASEL = { x: PAINTING_STOP.x + Math.sin(PAINTING_STOP.facing) * 1.9, z: PAINTING_STOP.z + Math.cos(PAINTING_STOP.facing) * 1.9, facing: PAINTING_STOP.facing + Math.PI };
const navigator = createWalkNavigator(HOMES, BENCHES);
export interface Resident {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; facing: number; walk: number;
  lookFacing: number; routeStop: number; path: { x: number; z: number }[]; pathIndex: number; stuckFor: number;
  radius: number; stoppedUntil: number; chooseAt: number; targetX: number; targetZ: number;
  waveUntil: number; greeted: number;
  /** 草の上に座っている時刻の終わりと、次にプレイヤーへ手を振れる時刻 */
  sitUntil: number; noticeAt: number;
}
export type LifeEvent = PlayEvent | 'greet';
export interface Life {
  actors: Resident[]; elapsed: number; resting: boolean; restBench: number | null; jumpHeld: boolean; greetings: number;
  /** 画面側が毎フレーム書き込む、いまの時間帯と天気 */
  moment: Moment; snow: boolean;
  greeted: boolean[]; photos: number; play: Play;
  /** 画面側が読み取って空にする、音と演出のきっかけ */
  events: LifeEvent[];
}
export function createLife(): Life {
  return { actors: RESIDENTS.map((_, i) => {
    const angle = (i - 1) / 8 * Math.PI * 2;
    const x = i === 0 ? 0 : i === 1 ? 4 : Math.cos(angle) * 12;
    const z = i === 0 ? 0 : i === 1 ? -2 : Math.sin(angle) * 12;
    return { x, z, y: groundHeight(x, z), vx: 0, vy: 0, vz: 0, facing: i === 0 ? Math.PI : 0, walk: 0, radius: i === 0 ? 1.3 : 1.12,
      stoppedUntil: i === 0 ? 0 : 2 + i * 0.45, chooseAt: 0, lookFacing: i === 0 ? Math.PI : 0, routeStop: 0, path: [], pathIndex: 0, stuckFor: 0, targetX: x, targetZ: z,
      waveUntil: 0, greeted: 0, sitUntil: 0, noticeAt: 1 };
  }), elapsed: 0, resting: false, restBench: null, jumpHeld: false, greetings: 0,
    moment: 'day', snow: false, greeted: RESIDENTS.map(() => false), photos: 0, play: createPlay(), events: [] };
}
const TREE_SOLIDS = TREE_SPOTS.map((p) => ({ x: p.x, z: p.z, radius: 0.35 }));
const HOME_SOLIDS = HOMES.map((p) => ({ x: p.x, z: p.z, radius: 3.7 }));
const OBSTACLES = [...TREE_SOLIDS, ...HOME_SOLIDS, ...GOAL_POSTS, { x: EASEL.x, z: EASEL.z, radius: 0.55 }];
// ボールにとってはベンチも丸い障害物として扱う（細かい形までは要らない）
const BALL_SOLIDS = [...OBSTACLES, ...BENCHES.map((p) => ({ x: p.x, z: p.z, radius: 1.5 }))];
function pushEvent(life: Life, event: LifeEvent) { if (life.events.length < 32) life.events.push(event); }
function keepInField(a: Resident) {
  const radius = Math.hypot(a.x, a.z), limit = WORLD_RADIUS - a.radius;
  if (radius > limit) { a.x *= limit / radius; a.z *= limit / radius; }
  for (const p of OBSTACLES) {
    const dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz), minimum = a.radius + p.radius;
    if (d < minimum) { a.x = p.x + (d ? dx / d : 1) * minimum; a.z = p.z + (d ? dz / d : 0) * minimum; }
  }
  for (const bench of BENCHES) {
    if (a.y > groundHeight(bench.x, bench.z) + 1.8) continue;
    const localX = a.x - bench.x, localZ = a.z - bench.z;
    const closestX = Math.max(-1.7, Math.min(1.7, localX));
    const closestZ = Math.max(-0.75, Math.min(0.55, localZ));
    const dx = localX - closestX, dz = localZ - closestZ, distance = Math.hypot(dx, dz);
    if (distance >= a.radius) continue;
    if (distance > 0.0001) {
      a.x += dx / distance * (a.radius - distance); a.z += dz / distance * (a.radius - distance);
    } else {
      const sides = [{ gap: localX + 1.7, x: -1, z: 0 }, { gap: 1.7 - localX, x: 1, z: 0 }, { gap: localZ + 0.75, x: 0, z: -1 }, { gap: 0.55 - localZ, x: 0, z: 1 }];
      const side = sides.reduce((best, candidate) => candidate.gap < best.gap ? candidate : best);
      a.x += side.x * (side.gap + a.radius); a.z += side.z * (side.gap + a.radius);
    }
  }
  const floor = groundHeight(a.x, a.z);
  if (a.y < floor) { a.y = floor; a.vy = 0; }
}
export function lifeActions(life: Life) {
  const player = life.actors[0];
  let closest = -1, distance = 5;
  life.actors.slice(1).forEach((a, i) => { const d = Math.hypot(a.x - player.x, a.z - player.z); if (d < distance) { closest = i + 1; distance = d; } });
  let bench = -1; distance = 4;
  BENCHES.forEach((p, i) => { const d = Math.hypot(p.x - player.x, p.z - player.z); if (d < distance) { bench = i; distance = d; } });
  return {
    greet: { kind: 'greet' as const, index: closest, label: 'あいさつ', available: closest >= 0 },
    rest: life.resting ? { kind: 'stand' as const, index: -1, label: '立ち上がる' } : { kind: 'sit' as const, index: bench, label: bench >= 0 ? 'ベンチに座る' : 'ひと休み' },
  };
}
export function lifeAction(life: Life) {
  const actions = lifeActions(life);
  if (life.resting || (actions.rest.index >= 0 && Math.hypot(life.actors[0].x - BENCHES[actions.rest.index].x, life.actors[0].z - BENCHES[actions.rest.index].z) < 2)) return actions.rest;
  return actions.greet.available ? actions.greet : actions.rest;
}
export function interact(life: Life, choice?: 'greet' | 'rest') {
  const action = choice ? lifeActions(life)[choice] : lifeAction(life), player = life.actors[0];
  if (action.kind === 'stand') { if (life.restBench !== null) player.z = BENCHES[life.restBench].z + 2; life.resting = false; life.restBench = null; player.y = groundHeight(player.x, player.z); return { name: 'ツッキーくん', text: 'さあ、またゆっくりお散歩しよう。' }; }
  if (action.kind === 'greet') {
    if (action.index < 0) return { name: 'あいさつ', text: '仲間の近くへ行って、声をかけよう。' };
    const index = action.index, other = life.actors[index], resident = RESIDENTS[index];
    other.stoppedUntil = life.elapsed + 5; other.vx = other.vz = 0; other.sitUntil = 0;
    // 立ち止まっている最中なら、あいさつのあとに次の行き先を選び直す（古い予定のままだと行き先を1つ飛ばす）
    if (Number.isFinite(other.chooseAt)) other.chooseAt = other.stoppedUntil;
    // うれしくて、ぴょんと跳ねる
    if (other.y <= groundHeight(other.x, other.z) + 0.01) other.vy = 5;
    other.facing = Math.atan2(player.x - other.x, player.z - other.z); other.lookFacing = other.facing;
    if (!life.resting) player.facing = Math.atan2(other.x - player.x, other.z - player.z);
    // 3回に1回は時間帯のひとこと。残りは、いつものせりふを順番に
    const count = other.greeted++, timely = resident.moments[life.moment];
    const text = life.snow && count % 5 === 3 ? SNOW_LINES[index % SNOW_LINES.length]
      : timely && count % 3 === 1 ? timely
      : resident.greetings[(timely ? count - Math.floor((count + 1) / 3) : count) % resident.greetings.length];
    life.greetings++; life.greeted[index] = true;
    other.waveUntil = player.waveUntil = life.elapsed + 2.4;
    pushEvent(life, 'greet');
    return { name: resident.name, text };
  }
  life.resting = true; life.restBench = action.index >= 0 ? action.index : null;
  player.vx = player.vy = player.vz = 0;
  player.y = groundHeight(player.x, player.z) + 0.17;
  if (life.restBench !== null) { const p = BENCHES[life.restBench]; player.x = p.x; player.z = p.z; player.y = groundHeight(p.x, p.z) + 0.98; player.facing = 0; }
  return { name: 'ひと休み', text: '風と雲を眺めながら、ゆっくり過ごそう。' };
}
export function stepLife(life: Life, seconds: number, input: { x: number; z: number; jump: boolean }) {
  const duration = Math.max(0, Math.min(seconds, 0.1));
  if (!duration) return;
  const steps = Math.ceil(duration * 60), dt = duration / steps;
  life.elapsed += Math.max(0, seconds);
  for (let step = 0; step < steps; step++) {
    life.actors.forEach((a, i) => {
      if (i === 0 && life.resting) return;
      let x = input.x, z = input.z;
      if (i > 0) {
        const route = RESIDENT_WALKS[i];
        if (life.elapsed >= a.stoppedUntil) {
          if (life.elapsed >= a.chooseAt || a.stuckFor > 3) {
            const stop = route[a.routeStop];
            a.path = navigator.plan(a, stop); a.pathIndex = 0; a.stuckFor = 0;
            a.chooseAt = Infinity;
            if (!a.path.length) a.path = [{ x: a.x, z: a.z }];
          }
          while (a.pathIndex < a.path.length && Math.hypot(a.path[a.pathIndex].x - a.x, a.path[a.pathIndex].z - a.z) < 1) a.pathIndex++;
          const waypoint = a.path[a.pathIndex], following = a.path[a.pathIndex + 1];
          if (waypoint && following && life.actors.some(other => other !== a && Math.hypot(other.x - waypoint.x, other.z - waypoint.z) < 2.5) && navigator.segmentClear(a, following)) a.pathIndex++;
          const finalPoint = a.path[a.path.length - 1];
          if (a.pathIndex === a.path.length - 1 && finalPoint && Math.hypot(a.x - finalPoint.x, a.z - finalPoint.z) < 3.5 && life.actors.some(other => other !== a && Math.hypot(other.x - finalPoint.x, other.z - finalPoint.z) < 2.5)) a.pathIndex++;
          const next = a.path[a.pathIndex];
          if (next) { a.targetX = next.x; a.targetZ = next.z; x = next.x - a.x; z = next.z - a.z; }
          else {
            const stop = route[a.routeStop];
            a.stoppedUntil = life.elapsed + stop.pause; a.chooseAt = a.stoppedUntil;
            a.routeStop = (a.routeStop + 1) % route.length; a.lookFacing = stop.facing; x = z = 0;
            if (stop.sit) a.sitUntil = a.stoppedUntil - 0.8;
          }
          // Give nearby walkers room instead of converging on the same point.
          for (const other of life.actors) {
            if (other === a) continue;
            const dx = a.x - other.x, dz = a.z - other.z, distance = Math.hypot(dx, dz);
            if (distance > 0.01 && distance < 3.3) { x += dx / distance * (3.3 - distance) * 0.8; z += dz / distance * (3.3 - distance) * 0.8; }
          }
        } else x = z = 0;
      }
      if (life.elapsed < a.stoppedUntil) x = z = 0;
      if (i > 0) {
        // 近くに来たプレイヤーに気づいて手を振る。立ち止まっているときは、そちらを向く
        const player = life.actors[0], away = Math.hypot(player.x - a.x, player.z - a.z), paused = life.elapsed < a.stoppedUntil;
        if (paused && away < 6 && life.elapsed >= a.sitUntil) a.lookFacing = Math.atan2(player.x - a.x, player.z - a.z);
        if (away < (paused ? 6 : 4.5) && life.elapsed >= a.noticeAt) { a.waveUntil = Math.max(a.waveUntil, life.elapsed + 1.8); a.noticeAt = life.elapsed + 25; }
      }
      const length = Math.hypot(x, z), factor = length > 1 ? 1 / length : 1, speed = i === 0 ? 6.5 : 1.6 + i % 3 * 0.25;
      const blend = 1 - Math.exp(-(length < 0.01 ? 16 : 10) * dt);
      a.vx += (x * factor * speed - a.vx) * blend; a.vz += (z * factor * speed - a.vz) * blend;
      if (i === 0 && input.jump && !life.jumpHeld && a.y <= groundHeight(a.x, a.z) + 0.001) a.vy = 9;
      const beforeX = a.x, beforeZ = a.z;
      a.vy -= 24 * dt; a.x += a.vx * dt; a.z += a.vz * dt; a.y += a.vy * dt; keepInField(a);
      if (i > 0 && life.elapsed >= a.stoppedUntil && a.pathIndex < a.path.length) a.stuckFor = Math.hypot(a.x - beforeX, a.z - beforeZ) < dt * 0.3 ? a.stuckFor + dt : Math.max(0, a.stuckFor - dt);
      const moving = Math.hypot(a.vx, a.vz);
      if (i > 0 && life.elapsed < a.stoppedUntil) { const difference = Math.atan2(Math.sin(a.lookFacing - a.facing), Math.cos(a.lookFacing - a.facing)); a.facing += difference * Math.min(1, 3 * dt); }
      else if (moving > 0.2) { const target = Math.atan2(a.vx, a.vz), difference = Math.atan2(Math.sin(target - a.facing), Math.cos(target - a.facing)); a.facing += difference * Math.min(1, 12 * dt); }
      a.walk += dt * moving * (i === 0 ? 1.8 : 3);
    });
    life.jumpHeld = input.jump;
    const events: PlayEvent[] = [];
    stepPlay(life.play, dt, life.elapsed, life.actors, BALL_SOLIDS, events);
    collectAcorns(life.play, life.actors[0], events);
    for (const event of events) {
      pushEvent(life, event);
      // ゴールとどんぐり集めの達成は、草原のみんなが手を振ってお祝いする
      if (event === 'goal' || event === 'acorns-all') for (const actor of life.actors) actor.waveUntil = life.elapsed + 3;
    }
    for (let pass = 0; pass < 6; pass++) for (let i = 0; i < life.actors.length; i++) for (let j = i + 1; j < life.actors.length; j++) {
      const a = life.actors[i], b = life.actors[j];
      if (Math.abs(a.y - b.y) > 2.8) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = a.radius + b.radius;
      if (d >= min) continue;
      const nx = d > 0.001 ? dx / d : 1, nz = d > 0.001 ? dz / d : 0, push = min - d + 0.002;
      const fixedA = i === 0 && life.resting;
      if (!fixedA) { a.x -= nx * push / 2; a.z -= nz * push / 2; keepInField(a); }
      b.x += nx * push * (fixedA ? 1 : 0.5); b.z += nz * push * (fixedA ? 1 : 0.5); keepInField(b);
    }
  }
}
export function lifeSnapshot(life: Life) {
  return {
    actors: life.actors.map((a) => ({ x: a.x, z: a.z, facing: a.facing })), resting: life.resting, actions: lifeActions(life),
    moment: life.moment, ball: { x: life.play.ball.x, z: life.play.ball.z }, goals: life.play.goals, acorns: life.play.acornCount,
  };
}
