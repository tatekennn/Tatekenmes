import { WORLD_RADIUS, TREE_SPOTS, PLAYGROUND, groundHeight } from './tukki-game';

// あそび場：ボールとゴール、草原のどんぐり集め。時間制限も失敗もない。

export const BALL_RADIUS = 0.75;
export const BALL_HOME = { x: PLAYGROUND.x + 3, z: PLAYGROUND.z };
/** ゴールは広場の西端に置き、口を東（広場側）へ向ける */
export const GOAL = { x: PLAYGROUND.x - 7.5, z: PLAYGROUND.z, halfWidth: 3.2, depth: 2.2, height: 3.1 };
export const GOAL_POSTS = [-1, 1].map((side) => ({ x: GOAL.x, z: GOAL.z + side * GOAL.halfWidth, radius: 0.16 }));

/** どんぐりは木の根もと（広場の中心側）に落ちている */
export const ACORN_SPOTS = TREE_SPOTS
  .filter((tree) => Math.hypot(tree.x - PLAYGROUND.x, tree.z - PLAYGROUND.z) > PLAYGROUND.radius + 6)
  .filter((_, i) => i % 2 === 0)
  .slice(0, 10)
  .map((tree) => { const distance = Math.hypot(tree.x, tree.z); return { x: tree.x - tree.x / distance * 2.3, z: tree.z - tree.z / distance * 2.3 }; });

export interface Ball { x: number; y: number; z: number; vx: number; vy: number; vz: number; inGoal: boolean; strayFor: number; kickedAt: number }
export interface Play { ball: Ball; goals: number; goalAt: number; acorns: boolean[]; acornCount: number }
type Body = { x: number; y: number; z: number; vx: number; vz: number; radius: number };
type Solid = { x: number; z: number; radius: number };
export type PlayEvent = 'kick' | 'goal' | 'acorn' | 'acorns-all';

function homeBall(): Ball {
  return { x: BALL_HOME.x, z: BALL_HOME.z, y: groundHeight(BALL_HOME.x, BALL_HOME.z) + BALL_RADIUS, vx: 0, vy: 0, vz: 0, inGoal: false, strayFor: 0, kickedAt: -1 };
}
export function createPlay(): Play {
  return { ball: homeBall(), goals: 0, goalAt: -1, acorns: ACORN_SPOTS.map(() => false), acornCount: 0 };
}

function bounceOff(ball: Ball, x: number, z: number, minimum: number, bounce: number) {
  const dx = ball.x - x, dz = ball.z - z, distance = Math.hypot(dx, dz);
  if (distance >= minimum) return;
  const nx = distance > 0.001 ? dx / distance : 1, nz = distance > 0.001 ? dz / distance : 0;
  ball.x = x + nx * minimum; ball.z = z + nz * minimum;
  const into = ball.vx * nx + ball.vz * nz;
  if (into < 0) { ball.vx -= (1 + bounce) * into * nx; ball.vz -= (1 + bounce) * into * nz; }
}

export function stepPlay(play: Play, dt: number, elapsed: number, bodies: Body[], solids: Solid[], events: PlayEvent[]) {
  const ball = play.ball;
  if (play.goalAt >= 0 && elapsed - play.goalAt > 2.6) { play.ball = homeBall(); play.goalAt = -1; return; }

  ball.vy -= 22 * dt;
  ball.x += ball.vx * dt; ball.z += ball.vz * dt; ball.y += ball.vy * dt;
  const floor = groundHeight(ball.x, ball.z) + BALL_RADIUS;
  if (ball.y <= floor) {
    ball.y = floor; ball.vy = ball.vy < -2.5 ? -ball.vy * 0.5 : 0;
    const drag = Math.exp(-0.9 * dt); ball.vx *= drag; ball.vz *= drag;
    if (Math.hypot(ball.vx, ball.vz) < 0.05) ball.vx = ball.vz = 0;
  }

  for (const body of bodies) {
    if (ball.y - BALL_RADIUS > body.y + 3.2) continue;
    const dx = ball.x - body.x, dz = ball.z - body.z, distance = Math.hypot(dx, dz), minimum = body.radius * 0.85 + BALL_RADIUS;
    if (distance >= minimum) continue;
    const nx = distance > 0.001 ? dx / distance : 1, nz = distance > 0.001 ? dz / distance : 0;
    ball.x = body.x + nx * minimum; ball.z = body.z + nz * minimum;
    const approach = (ball.vx - body.vx) * nx + (ball.vz - body.vz) * nz;
    if (approach >= 0) continue;
    // 触れただけでも少し転がるように、最低限の押し出しを足す
    const push = -approach * 1.35 + 1.2;
    ball.vx += nx * push; ball.vz += nz * push; ball.vy = Math.max(ball.vy, Math.min(5.5, push * 0.28));
    if (push > 3 && elapsed - ball.kickedAt > 0.25) { ball.kickedAt = elapsed; events.push('kick'); }
  }
  for (const solid of solids) bounceOff(ball, solid.x, solid.z, solid.radius + BALL_RADIUS, 0.5);
  const edge = Math.hypot(ball.x, ball.z), limit = WORLD_RADIUS - 1.5;
  if (edge > limit) bounceOff(ball, ball.x / edge * (limit + 10), ball.z / edge * (limit + 10), 10, 0.5);

  const height = ball.y - BALL_RADIUS - groundHeight(ball.x, ball.z);
  if (ball.inGoal) {
    // 入ったボールはネットの中で止める
    const damp = Math.exp(-6 * dt); ball.vx *= damp; ball.vz *= damp;
    ball.x = Math.min(GOAL.x - 0.3, Math.max(GOAL.x - GOAL.depth + 0.6, ball.x));
    ball.z = Math.min(GOAL.z + GOAL.halfWidth - 0.6, Math.max(GOAL.z - GOAL.halfWidth + 0.6, ball.z));
  } else if (height < GOAL.height && ball.x < GOAL.x) {
    const inside = ball.x > GOAL.x - GOAL.depth && Math.abs(ball.z - GOAL.z) < GOAL.halfWidth;
    if (inside) {
      ball.inGoal = true;
      if (play.goalAt < 0) { play.goals++; play.goalAt = elapsed; events.push('goal'); }
    } else {
      // 裏や横からは入れない：ネットの外面で跳ね返す
      const nearX = Math.min(GOAL.x, Math.max(GOAL.x - GOAL.depth, ball.x));
      const nearZ = Math.min(GOAL.z + GOAL.halfWidth, Math.max(GOAL.z - GOAL.halfWidth, ball.z));
      bounceOff(ball, nearX, nearZ, BALL_RADIUS, 0.3);
    }
  }

  // 遠くで止まったままのボールは、あそび場へ戻す
  const stray = !ball.inGoal && Math.hypot(ball.x - BALL_HOME.x, ball.z - BALL_HOME.z) > 24 && Math.hypot(ball.vx, ball.vz) < 0.3;
  ball.strayFor = stray ? ball.strayFor + dt : 0;
  if (ball.strayFor > 8) play.ball = homeBall();
}

export function collectAcorns(play: Play, player: { x: number; y: number; z: number }, events: PlayEvent[]) {
  if (player.y - groundHeight(player.x, player.z) > 1.5) return;
  ACORN_SPOTS.forEach((spot, i) => {
    if (play.acorns[i] || Math.hypot(spot.x - player.x, spot.z - player.z) > 1.9) return;
    play.acorns[i] = true; play.acornCount++;
    events.push(play.acornCount === ACORN_SPOTS.length ? 'acorns-all' : 'acorn');
  });
}
