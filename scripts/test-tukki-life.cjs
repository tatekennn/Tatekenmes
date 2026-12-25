const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const ts = require('typescript');
const cache = new Map();
function load(file) {
  const absolute = path.resolve(__dirname, '..', file);
  if (cache.has(absolute)) return cache.get(absolute).exports;
  const module = { exports: {} }; cache.set(absolute, module);
  const code = ts.transpileModule(fs.readFileSync(absolute, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  new Function('require', 'module', 'exports', code)((name) => load(path.relative(path.resolve(__dirname, '..'), path.resolve(path.dirname(absolute), `${name}.ts`))), module, module.exports);
  return module.exports;
}
const { createLife, stepLife, interact, lifeAction, BENCHES, HOMES } = load('src/lib/tukki-life.ts');
const { groundHeight, WORLD_RADIUS, TREE_SPOTS } = load('src/lib/tukki-game.ts');
const idle = { x: 0, z: 0, jump: false };
function advance(life, seconds, input = idle) { for (let i = 0; i < Math.ceil(seconds * 60); i++) stepLife(life, 1 / 60, input); }
function isolate(life) { life.actors.slice(1).forEach((a, i) => { a.x = Math.cos(i / 8 * Math.PI * 2) * 50; a.z = Math.sin(i / 8 * Math.PI * 2) * 50; a.y = groundHeight(a.x, a.z); a.stoppedUntil = 1000; }); }

test('greeting stops a nearby resident, turns toward the player and returns their dialogue', () => {
  const life = createLife(), friend = life.actors[1];
  assert.equal(lifeAction(life).kind, 'greet');
  const message = interact(life);
  assert.equal(message.name, 'みどり'); assert(message.text.length > 5);
  assert(friend.stoppedUntil >= 5); assert.equal(life.greetings, 1);
  const position = { x: friend.x, z: friend.z }; advance(life, 2);
  assert(Math.hypot(friend.x - position.x, friend.z - position.z) < 0.01);
});

test('bench resting stays seated even with movement input, and standing returns to the ground', () => {
  const life = createLife(); isolate(life); const p = life.actors[0], bench = BENCHES[0];
  p.x = bench.x + 1; p.z = bench.z; p.y = groundHeight(p.x, p.z);
  assert.equal(lifeAction(life).label, 'ベンチに座る'); interact(life);
  assert(life.resting); assert.equal(p.x, bench.x); assert.equal(p.z, bench.z);
  const height = p.y; advance(life, 3, { x: 1, z: 1, jump: true });
  assert.equal(p.x, bench.x); assert.equal(p.y, height); assert.equal(lifeAction(life).kind, 'stand');
  interact(life); assert(!life.resting); assert.equal(p.y, groundHeight(p.x, p.z));
});

test('resting on grass and then standing is available away from others', () => {
  const life = createLife(); isolate(life); life.actors[0].x = 8; life.actors[0].z = 0;
  assert.equal(lifeAction(life).label, 'ひと休み'); interact(life); assert(life.resting); assert.equal(life.restBench, null);
  interact(life); assert(!life.resting);
});

test('movement changes direction without drift and release brakes', () => {
  const life = createLife(); isolate(life); const p = life.actors[0];
  advance(life, 0.5, { x: 0, z: -1, jump: false }); assert(p.vz < -6);
  advance(life, 0.5, { x: 1, z: 0, jump: false }); assert(p.vx > 6); assert(Math.abs(p.vz) < 0.1);
  advance(life, 0.4); assert(Math.abs(p.vx) < 0.02);
});

test('jump lands and a held jump does not keep repeating', () => {
  const life = createLife(); isolate(life); advance(life, 0.2, { ...idle, jump: true }); assert(life.actors[0].y > 0.5);
  advance(life, 1.5, { ...idle, jump: true }); assert.equal(life.actors[0].y, 0);
});

test('residents stroll slowly and living continues beyond one minute', () => {
  const life = createLife(), initial = life.actors.map(a => ({ x: a.x, z: a.z }));
  advance(life, 120);
  assert(life.elapsed > 119); assert(life.actors.slice(1).every((a, i) => Math.hypot(a.x - initial[i + 1].x, a.z - initial[i + 1].z) > 1));
  assert(life.actors.slice(1).every(a => Math.hypot(a.vx, a.vz) <= 2.11));
});

test('characters remain inside the field and outside houses and trees', () => {
  const life = createLife(); advance(life, 35, { x: 1, z: 0, jump: false });
  for (const a of life.actors) {
    assert(Math.hypot(a.x, a.z) <= WORLD_RADIUS - a.radius + 0.01);
    assert(a.y >= groundHeight(a.x, a.z) - 0.001);
    assert(TREE_SPOTS.every(p => Math.hypot(a.x - p.x, a.z - p.z) >= a.radius + 0.35 - 0.02));
    assert(HOMES.every(p => Math.hypot(a.x - p.x, a.z - p.z) >= a.radius + 3.7 - 0.02));
  }
});

test('neighbors separate gently without pushing a seated player off the bench', () => {
  const life = createLife(); isolate(life); const p = life.actors[0];
  p.x = BENCHES[0].x; p.z = BENCHES[0].z; interact(life);
  const other = life.actors[1]; other.x = p.x + 0.1; other.z = p.z; other.y = p.y;
  const x = p.x, z = p.z; stepLife(life, 1 / 60, idle);
  assert.equal(p.x, x); assert.equal(p.z, z); assert(Math.hypot(other.x - p.x, other.z - p.z) >= p.radius + other.radius - 0.01);
});

test('rest and greeting can be chosen independently beside a friend and bench', () => {
  const life = createLife(); isolate(life); const p = life.actors[0], friend = life.actors[1], bench = BENCHES[0];
  p.x = bench.x; p.z = bench.z + 2.2; p.y = groundHeight(p.x, p.z);
  friend.x = p.x + 3; friend.z = p.z; friend.y = p.y;
  const greeting = interact(life, 'greet'); assert.equal(greeting.name, 'みどり'); assert(!life.resting);
  interact(life, 'rest'); assert(life.resting); assert.equal(life.restBench, 0);
  const facing = p.facing; interact(life, 'greet'); assert(life.resting); assert.equal(p.facing, facing);
  interact(life, 'rest'); assert(!life.resting);
});

test('greeting without a nearby friend never switches to resting', () => {
  const life = createLife(); isolate(life);
  interact(life, 'greet'); assert(!life.resting); assert.equal(life.greetings, 0);
});

test('player and residents cannot walk through the front, back or ends of a bench', () => {
  for (const index of [0, 1]) for (const direction of [{ x: 0, z: -1 }, { x: 0, z: 1 }, { x: -1, z: 0 }, { x: 1, z: 0 }]) {
    const life = createLife(); isolate(life); const a = life.actors[index], bench = BENCHES[0];
    if (index) { life.actors[0].x = 40; life.actors[0].z = 0; }
    a.x = bench.x - direction.x * 5; a.z = bench.z - direction.z * 5; a.y = groundHeight(a.x, a.z);
    a.stoppedUntil = 0; a.chooseAt = 1000; a.targetX = bench.x + direction.x * 5; a.targetZ = bench.z + direction.z * 5;
    for (let frame = 0; frame < 180; frame++) {
      stepLife(life, 1 / 60, { ...direction, jump: false });
      const dx = a.x - Math.max(bench.x - 1.7, Math.min(bench.x + 1.7, a.x));
      const dz = a.z - Math.max(bench.z - 0.75, Math.min(bench.z + 0.55, a.z));
      assert(Math.hypot(dx, dz) >= a.radius - 0.01);
    }
  }
});

const { RESIDENT_WALKS, createWalkNavigator } = load('src/lib/tukki-walk.ts');
test('resident routes have distinct destinations and clear paths around village props', () => {
  const nav = createWalkNavigator(HOMES, BENCHES), life = createLife();
  assert.equal(new Set(RESIDENT_WALKS.slice(1).map(route => JSON.stringify(route))).size, 8);
  RESIDENT_WALKS.slice(1).forEach((route, i) => {
    let from = life.actors[i + 1];
    for (const stop of route) {
      const path = nav.plan(from, stop); assert(path.length > 0);
      for (const next of path) { assert(nav.clear(next)); assert(nav.segmentClear(from, next)); from = next; }
    }
  });
});

test('every resident visits multiple stops and takes pauses during a three minute stroll', () => {
  const life = createLife(), visited = life.actors.map(() => new Set()), pauses = life.actors.map(() => 0);
  for (let frame = 0; frame < 180 * 30; frame++) {
    stepLife(life, 1 / 30, idle);
    life.actors.slice(1).forEach((a, i) => {
      visited[i + 1].add(a.routeStop);
      if (life.elapsed > 10 && a.stoppedUntil > life.elapsed) pauses[i + 1]++;
      const floor = groundHeight(a.x, a.z);
      assert(a.y >= floor - 0.01); assert(HOMES.every(h => Math.hypot(a.x - h.x, a.z - h.z) >= a.radius + 3.7 - 0.01));
    });
  }
  life.actors.slice(1).forEach((_, i) => { assert(visited[i + 1].size >= 3, `resident ${i + 1} keeps making progress: ${JSON.stringify(life.actors[i + 1])}`); assert(pauses[i + 1] > 30); });
});

const { skyAt, sunDirection, moonDirection, nightLevel, lampLevel, momentOf, nextMoment, advanceClock, createClock, isSnowSeason, isSantaSeason, MOMENTS, DAY_SECONDS } = load('src/lib/tukki-sky.ts');
test('the day turns smoothly: no jump in sky or light between neighbouring moments', () => {
  let before = skyAt(0);
  for (let i = 1; i <= 2000; i++) {
    const now = skyAt(i / 2000);
    for (const name of ['top', 'bottom', 'light', 'hemiSky']) now[name].forEach((value, c) => { assert(value >= 0 && value <= 1); assert(Math.abs(value - before[name][c]) < 0.02, `${name} jumps at ${i / 2000}`); });
    assert(Math.abs(now.lightPower - before.lightPower) < 0.02); assert(now.hemiPower > 0.7, 'never too dark to see friends');
    before = now;
  }
});

test('sun and moon take turns, lamps come on before the stars, and each moment button lands in its own moment', () => {
  assert(sunDirection(0.5)[1] > 0.7); assert(sunDirection(0)[1] < 0); assert(moonDirection(0)[1] > 0.3); assert(moonDirection(0.5)[1] < 0);
  for (let t = 0; t < 1; t += 0.01) { const s = sunDirection(t), m = moonDirection(t); assert(Math.abs(Math.hypot(...s) - 1) < 1e-9); assert(s[1] > 0 || m[1] > 0 || nightLevel(t) < 1); }
  assert.equal(nightLevel(0.5), 0); assert.equal(nightLevel(0), 1); assert.equal(lampLevel(0.5), 0); assert.equal(lampLevel(0.9), 1);
  assert(lampLevel(0.75) > nightLevel(0.75));
  for (const moment of MOMENTS) assert.equal(momentOf(moment.time), moment.id);
  assert.deepEqual(['morning', 'day', 'evening', 'night'].map(id => nextMoment(id).id), ['day', 'evening', 'night', 'morning']);
});

test('time flows slowly forward, fast-forwards to a chosen moment without overshooting, and wraps past midnight', () => {
  const clock = createClock(new Date(2026, 11, 25, 12, 0)); assert.equal(clock.time, 0.5);
  advanceClock(clock, DAY_SECONDS / 4); assert(Math.abs(clock.time - 0.75) < 1e-9);
  clock.goal = 0.3; let frames = 0;
  while (clock.goal !== null && frames++ < 1000) { const previous = clock.time; advanceClock(clock, 1 / 60); assert(clock.time > previous || clock.time < 0.31); }
  assert.equal(clock.time, 0.3); assert(frames < 600, 'arrives within ten seconds');
  assert(isSnowSeason(new Date(2026, 11, 25))); assert(isSnowSeason(new Date(2027, 1, 1))); assert(!isSnowSeason(new Date(2027, 3, 1)));
  assert(isSantaSeason(new Date(2026, 11, 25))); assert(!isSantaSeason(new Date(2026, 11, 26))); assert(!isSantaSeason(new Date(2027, 0, 1)));
});

test('greetings cycle through every line, add a timely one, and make both sides wave', () => {
  const { RESIDENTS } = load('src/lib/tukki-life.ts');
  for (const moment of ['morning', 'day', 'evening', 'night']) {
    const life = createLife(); life.moment = moment; const said = new Set();
    for (let i = 0; i < 9; i++) said.add(interact(life, 'greet').text);
    const expected = new Set([...RESIDENTS[1].greetings, ...(RESIDENTS[1].moments[moment] ? [RESIDENTS[1].moments[moment]] : [])]);
    assert.deepEqual([...said].sort(), [...expected].sort());
    assert(life.actors[0].waveUntil > 2 && life.actors[1].waveUntil > 2); assert(life.greeted[1]); assert(life.events.includes('greet'));
  }
  const snowy = createLife(); snowy.snow = true; const lines = []; for (let i = 0; i < 5; i++) lines.push(interact(snowy, 'greet').text);
  assert(lines[3].includes('雪'));
  for (const resident of RESIDENTS.slice(1)) { assert(resident.greetings.length >= 3); for (const id of ['morning', 'evening', 'night']) assert(resident.moments[id].length > 5); }
});

const { BALL_HOME, BALL_RADIUS, GOAL, GOAL_POSTS, ACORN_SPOTS } = load('src/lib/tukki-play.ts');
const { PLAYGROUND } = load('src/lib/tukki-game.ts');
function toPlayground(life, x, z) { isolate(life); const p = life.actors[0]; p.x = x; p.z = z; p.y = groundHeight(x, z); return p; }

test('the playground sits clear of trees, homes and resident routes', () => {
  const stops = RESIDENT_WALKS.flat();
  for (const spot of [...TREE_SPOTS, ...HOMES, ...stops]) assert(Math.hypot(spot.x - PLAYGROUND.x, spot.z - PLAYGROUND.z) > PLAYGROUND.radius + 4);
  assert(Math.hypot(GOAL.x - GOAL.depth, GOAL.z) < WORLD_RADIUS - 6);
  const life = createLife(); advance(life, 5);
  assert.equal(life.play.ball.x, BALL_HOME.x); assert.equal(life.play.ball.z, BALL_HOME.z, 'an untouched ball stays put');
});

test('walking into the ball kicks it away, and it rolls to a stop inside the field', () => {
  const life = createLife(), p = toPlayground(life, BALL_HOME.x, BALL_HOME.z + 5);
  advance(life, 1.2, { x: 0, z: -1, jump: false });
  const ball = life.play.ball; assert(ball.z < BALL_HOME.z - 1.5, 'ball moved ahead of the player'); assert(life.events.includes('kick'));
  assert(Math.hypot(ball.x - p.x, ball.z - p.z) >= p.radius * 0.85 + BALL_RADIUS - 0.05);
  advance(life, 20);
  assert.equal(Math.hypot(life.play.ball.vx, life.play.ball.vz), 0); assert(Math.hypot(life.play.ball.x, life.play.ball.z) <= WORLD_RADIUS - 1.4);
  assert(Math.abs(life.play.ball.y - groundHeight(life.play.ball.x, life.play.ball.z) - BALL_RADIUS) < 0.01);
});

test('dribbling the ball west scores once, everyone cheers, and the ball comes back', () => {
  const life = createLife(); toPlayground(life, BALL_HOME.x + 4, BALL_HOME.z);
  let frames = 0; while (life.play.goals === 0 && frames++ < 60 * 12) stepLife(life, 1 / 60, { x: -1, z: 0, jump: false });
  assert.equal(life.play.goals, 1); assert(life.events.includes('goal')); assert(life.actors.every(a => a.waveUntil > life.elapsed));
  advance(life, 1, { x: -1, z: 0, jump: false }); assert.equal(life.play.goals, 1, 'a ball resting in the net is not counted twice');
  assert(life.play.ball.x < GOAL.x && life.play.ball.x > GOAL.x - GOAL.depth);
  advance(life, 3); assert.equal(life.play.ball.x, BALL_HOME.x); assert(!life.play.ball.inGoal);
});

test('the ball cannot enter the goal from behind or through a post', () => {
  for (const start of [{ x: GOAL.x - GOAL.depth - 4, z: GOAL.z, vx: 9, vz: 0 }, { x: GOAL.x - 1, z: GOAL.z - GOAL.halfWidth - 4, vx: 0, vz: 9 }, { x: GOAL.x + 4, z: GOAL_POSTS[0].z, vx: -9, vz: 0 }]) {
    const life = createLife(); isolate(life); life.actors[0].x = 40; life.actors[0].z = 30;
    Object.assign(life.play.ball, start, { y: groundHeight(start.x, start.z) + BALL_RADIUS });
    advance(life, 3); assert.equal(life.play.goals, 0, JSON.stringify(start));
  }
});

test('a ball left far away rolls home by itself', () => {
  const life = createLife(); isolate(life);
  Object.assign(life.play.ball, { x: 30, z: 30, y: groundHeight(30, 30) + BALL_RADIUS });
  advance(life, 7); assert.equal(life.play.ball.x, 30); advance(life, 2); assert.equal(life.play.ball.x, BALL_HOME.x);
});

test('all ten acorns can be reached and collected exactly once', () => {
  assert.equal(ACORN_SPOTS.length, 10);
  const life = createLife(); isolate(life); const p = life.actors[0];
  ACORN_SPOTS.forEach((spot, i) => {
    assert(Math.hypot(spot.x, spot.z) < WORLD_RADIUS - 3);
    assert(TREE_SPOTS.every(t => Math.hypot(t.x - spot.x, t.z - spot.z) >= 2.2), 'room to stand beside the tree');
    assert(HOMES.every(h => Math.hypot(h.x - spot.x, h.z - spot.z) > 7));
    p.x = spot.x; p.z = spot.z; p.y = groundHeight(p.x, p.z); advance(life, 0.1);
    assert(Math.hypot(p.x - spot.x, p.z - spot.z) < 0.2, 'nothing pushes the player off the spot');
    assert.equal(life.play.acornCount, i + 1); advance(life, 0.1); assert.equal(life.play.acornCount, i + 1);
  });
  assert.equal(life.events.filter(e => e === 'acorn').length, 9); assert.equal(life.events.filter(e => e === 'acorns-all').length, 1);
});

const { MEMORIES, newMemories, POND_VIEW, PICNIC, SIGN } = load('src/lib/tukki-memories.ts');
test('memories are earned by doing things, never twice, and every one is reachable', () => {
  assert.equal(new Set(MEMORIES.map(m => m.id)).size, MEMORIES.length); assert.equal(MEMORIES.length, 18);
  const life = createLife(), earned = new Set(), take = () => { const fresh = newMemories(life, earned); fresh.forEach(id => earned.add(id)); return fresh; };
  assert.deepEqual(take(), []);
  interact(life, 'greet'); assert.deepEqual(take(), ['greet-green']); assert.deepEqual(take(), []);
  life.actors.slice(2).forEach((a, i) => { life.actors[0].x = a.x + 3; life.actors[0].z = a.z; life.actors[1].x = 50; interact(life, 'greet'); });
  assert.equal(take().length, 7);
  const p = toPlayground(life, 20, 0); interact(life, 'rest'); assert.deepEqual(take(), ['grass']);
  life.moment = 'night'; assert.deepEqual(take(), ['stars']); interact(life, 'rest');
  p.x = BENCHES[0].x + 1; p.z = BENCHES[0].z; interact(life, 'rest'); assert.deepEqual(take(), ['bench']); interact(life, 'rest');
  life.moment = 'evening'; assert(take().includes('sunset'));
  for (const [id, spot] of [['sign', SIGN], ['picnic', PICNIC], ['pond', POND_VIEW]]) {
    assert(Math.hypot(spot.x, spot.z) < WORLD_RADIUS - 2); p.x = spot.x + 1.5; p.z = spot.z + 1.5; assert(take().includes(id), id);
  }
  p.x = -50.9; p.z = -25; assert(newMemories(life, new Set()).includes('pond'), 'anywhere along the shore counts'); p.x = -30; p.z = -16; assert(!newMemories(life, new Set()).includes('pond'));
  life.photos = 1; assert.deepEqual(take(), ['photo']);
  life.play.goals = 1; assert.deepEqual(take(), ['goal']);
  life.play.acornCount = ACORN_SPOTS.length; assert.deepEqual(take(), ['acorns']);
  assert.equal(earned.size, MEMORIES.length);
});

test('residents notice the player: a paused friend turns and waves, then waits before waving again', () => {
  const life = createLife(); isolate(life); const p = life.actors[0], friend = life.actors[1];
  p.x = 30; p.z = 0; friend.x = 34; friend.z = 0; friend.facing = friend.lookFacing = 0; life.elapsed = 5;
  advance(life, 1.5);
  assert(friend.waveUntil > life.elapsed - 1.5); assert(Math.abs(Math.atan2(Math.sin(friend.facing + Math.PI / 2), Math.cos(friend.facing + Math.PI / 2))) < 0.2, 'faces the player to the west');
  const first = friend.waveUntil; advance(life, 10); assert.equal(friend.waveUntil, first, 'no second wave during the cool-down');
  assert(life.actors.slice(2).every(a => a.waveUntil === 0), 'far friends do not wave');
});

test('a greeted friend hops for joy, stands up if seated, and carries on with the next stop afterwards', () => {
  const life = createLife(), friend = life.actors[1];
  friend.sitUntil = 100; friend.chooseAt = 100; friend.stoppedUntil = 100; const stop = friend.routeStop;
  interact(life, 'greet'); assert.equal(friend.sitUntil, 0); assert(friend.vy > 0);
  advance(life, 0.2); assert(friend.y > groundHeight(friend.x, friend.z) + 0.3);
  advance(life, 6); assert.equal(friend.routeStop, stop, 'does not skip a stop'); assert(Math.hypot(friend.vx, friend.vz) > 0.5, 'walking again');
});

test('some scenic stops are for sitting, and the easel stands in front of the painter without blocking her', () => {
  const { EASEL } = load('src/lib/tukki-life.ts');
  assert(RESIDENT_WALKS.flat().filter(stop => stop.sit).length >= 4);
  const stop = RESIDENT_WALKS[4][1]; assert(Math.abs(Math.hypot(EASEL.x - stop.x, EASEL.z - stop.z) - 1.9) < 1e-9);
  assert(TREE_SPOTS.every(t => Math.hypot(t.x - EASEL.x, t.z - EASEL.z) > 3));
  const life = createLife(); let sat = 0;
  for (let frame = 0; frame < 150 * 30; frame++) { stepLife(life, 1 / 30, idle); life.actors[0].x = 50; life.actors[0].z = 30; if (life.actors.some(a => life.elapsed < a.sitUntil)) sat++; }
  assert(sat > 60, 'someone sits down during a few minutes');
  const painter = life.actors[4]; assert(Math.hypot(painter.x - EASEL.x, painter.z - EASEL.z) >= painter.radius + 0.55 - 0.02);
});
