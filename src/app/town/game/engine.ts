// 覇気タウン simulation engine — economy, people AI, queues, calendar, save.
import {
  FacilityKind, FACILITIES, FACILITY_ORDER, GameState, Person, Plot, Settlement,
  W, H, COL_X, ROW_Y, PLOT_W, PLOT_H, PLAZA_INDEX, BUS_STOP, FOUNTAIN,
  DAYS_PER_MONTH, MONTHS_PER_YEAR, DAY_SECONDS, POP_CAP, SAVE_KEY, SAVE_KEY_V1,
  NAMES, FREE_JOBS, PHRASES, THANKS, VISITOR_PHRASES, NEWS_FLAVOR,
  RANKS, SYNERGY, seasonOf, isEventDay, SEASON_EVENT, plotDoor, plotFoot, yen,
} from './catalog';
import { parkBenches } from './render';

export interface EngineEvents {
  onToast: (msg: string) => void;
  onBanner: (title: string, sub: string) => void;
  onSettlement: (s: Settlement) => void;
  onSe: (name: 'coin' | 'heart' | 'build' | 'levelUp' | 'fanfare' | 'error') => void;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function makePlots(): Plot[] {
  const plots: Plot[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      plots.push({
        index: row * 4 + col, col, row, x: COL_X[col], y: ROW_Y[row],
        kind: null, level: 1, inside: [], queue: [], reserved: 0,
        usedToday: false, totalVisitors: 0, totalSales: 0,
      });
    }
  }
  plots[0].kind = 'office';
  plots[3].kind = 'cafe';
  plots[4].kind = 'shop';
  plots[8].kind = 'house';
  plots[11].kind = 'house';
  return plots;
}

let appearanceSeed = 0;
function makePerson(id: number, visitor: boolean, usedNames: Set<string>, x: number, y: number): Person {
  const free = NAMES.filter((n) => !usedNames.has(n));
  const name = visitor
    ? `${pick(NAMES)}さん`
    : free.length ? pick(free) : `${pick(NAMES)}${Math.floor(rand(10, 99))}`;
  appearanceSeed++;
  return {
    id, visitor, name, job: visitor ? '来訪者' : pick(FREE_JOBS),
    x, y, tx: x, ty: y, state: 'idle', wait: rand(0.2, 1.5),
    speed: rand(19, 26), dir: 'down', flip: false, animT: rand(0, 10), moving: false,
    hair: Math.floor(rand(0, 8)), skin: Math.floor(rand(0, 5)),
    clothes: Math.floor(rand(0, 16)), pants: Math.floor(rand(0, 6)),
    style: Math.floor(rand(0, 8)),
    level: 1, exp: 0, satisfaction: visitor ? 50 : 60, energy: 50,
    homePlot: -1, workPlot: -1,
    budget: visitor ? 700 : 500, paidVisitsToday: 0, visitsToday: 0,
    gaveUpToday: false, workedToday: false,
    targetPlot: -1, insideTimer: 0,
    bubble: '', bubbleIcon: '', bubbleT: 0, boostT: 0, cheerCooldown: 0,
    bagT: 0, stuckT: 0, lastX: x, lastY: y, benchX: 0, benchY: 0, lastKind: '', reservedPlot: -1, paidPrice: 0, path: [], pathIdx: 0,
  };
}

function freshState(): GameState {
  const plots = makePlots();
  const used = new Set<string>();
  const spots: [number, number][] = [[104, 138], [134, 146], [96, 112], [140, 108]];
  const people = spots.map(([x, y], i) => {
    const p = makePerson(i + 1, false, used, x, y);
    used.add(p.name);
    p.homePlot = i < 2 ? 8 : 11;
    return p;
  });
  return {
    money: 300, reputation: 0, rank: 1,
    year: 1, month: 1, day: 1, dayT: 0.14,
    plots, people, particles: [], floats: [],
    clouds: [0, 1, 2, 3].map((i) => ({ x: i * 90 + 20, y: 6 + (i % 3) * 12, s: 0.8 + (i % 2) * 0.5, v: 2 + i * 0.6 })),
    hakiPoints: 0, cheersToday: 0, paidVisitToday: false,
    visitorsPlanned: 0, visitorsSpawned: 0, satisfiedVisitorsToday: 0,
    kindsUsedToday: new Set(), ledger: { sales: 0, work: 0, subsidy: 0, build: 0, upkeep: 0 },
    monthStartMoney: 300, monthStartPop: 4, monthStartRep: 0,
    news: ['覇気タウンへようこそ！空き地をタップして町を育てよう'],
    nextId: 5, totalVisitors: 0, totalSales: 0,
    eventAnnouncedFor: '', migrated: false, dirty: false, time: 0,
  };
}

export class Engine {
  state: GameState;
  private ev: EngineEvents;
  private pendingArrivals = 0;
  private restoredDaily = false;
  private ambientT = 0;

  constructor(ev: EngineEvents) {
    this.ev = ev;
    this.state = this.load();
    this.refreshJobs();
    if (!this.restoredDaily) this.planVisitors();
  }

  // ---------- derived ----------
  residents(): Person[] {
    return this.state.people.filter((p) => !p.visitor);
  }
  population(): number {
    return this.residents().length;
  }
  housingCap(): number {
    return this.state.plots
      .filter((p) => p.kind === 'house')
      .reduce((s, p) => s + FACILITIES.house.capacity[p.level - 1], 0);
  }
  avgSatisfaction(): number {
    const r = this.residents();
    if (!r.length) return 0;
    return r.reduce((s, p) => s + p.satisfaction, 0) / r.length;
  }
  appealOf(plot: Plot): number {
    if (!plot.kind) return 0;
    const def = FACILITIES[plot.kind];
    let appeal = def.appeal[plot.level - 1];
    const synergies = SYNERGY[plot.kind] ?? [];
    let bonus = 0;
    for (const kind of synergies) {
      const near = this.state.plots.some(
        (q) => q.kind === kind && q.index !== plot.index &&
          Math.abs(q.col - plot.col) + Math.abs(q.row - plot.row) <= 2,
      );
      if (near) bonus++;
    }
    return appeal + Math.min(2, bonus);
  }
  publicAppeal(): number {
    return this.state.plots
      .filter((p) => p.kind && FACILITIES[p.kind].publicUse)
      .reduce((s, p) => s + this.appealOf(p), 0);
  }
  upkeepPerDay(): number {
    return this.state.plots
      .filter((p) => p.kind)
      .reduce((s, p) => s + FACILITIES[p.kind!].upkeep[p.level - 1], 0);
  }
  hakiNeed(): number {
    return 10 + 3 * Math.floor(Math.max(0, this.population() - 4) / 4);
  }
  rankConditions(rank: number): { label: string; ok: boolean }[] {
    const def = RANKS[rank - 1];
    const conds = [
      { label: `人口${def.pop}人（今${this.population()}人）`, ok: this.population() >= def.pop },
      { label: `評判${def.reputation}（今${this.state.reputation}）`, ok: this.state.reputation >= def.reputation },
    ];
    if (rank === 2) {
      conds.push({ label: '公園を1か所建てる', ok: this.state.plots.some((p) => p.kind === 'park') });
    }
    if (rank === 3) {
      const kinds = new Set(this.state.plots.filter((p) => p.kind).map((p) => p.kind));
      conds.push({ label: `施設4種以上（今${kinds.size}種）`, ok: kinds.size >= 4 });
    }
    if (rank === 4) {
      const lv3 = this.state.plots.filter((p) => p.kind && p.level >= 3).length;
      conds.push({ label: `Lv3施設3か所（今${lv3}か所）`, ok: lv3 >= 3 });
    }
    return conds;
  }
  nextGoalText(): string {
    if (this.state.rank >= 4) return '最高ランク達成！町をさらに育てよう';
    const next = RANKS[this.state.rank]; // rank+1 def
    const unmet = this.rankConditions(next.rank).filter((c) => !c.ok);
    if (!unmet.length) return `ランク${next.rank}条件達成！`;
    return `ランク${next.rank}まで: ${unmet.map((c) => c.label).join('・')}`;
  }
  upgradeablePlots(): Set<number> {
    const set = new Set<number>();
    for (const p of this.state.plots) {
      if (!p.kind || p.level >= 3) continue;
      if (p.level === 2 && this.state.rank < 3) continue;
      set.add(p.index);
    }
    return set;
  }

  // ---------- actions ----------
  cheer(personId: number): boolean {
    const p = this.state.people.find((q) => q.id === personId);
    if (!p || p.visitor) return false;
    if (p.state === 'inside' || p.state === 'sleep' || p.state === 'work') return false;
    p.energy = clamp(p.energy + 25, 0, 100);
    p.satisfaction = clamp(p.satisfaction + 2, 0, 100);
    p.boostT = 2;
    this.say(p, pick(THANKS), 'heart', 1.8);
    this.burst(p.x, p.y - 12, 'heart', 5);
    this.ev.onSe('heart');
    if (p.cheerCooldown <= 0 && this.state.cheersToday < 6) {
      p.cheerCooldown = 8;
      this.state.cheersToday++;
      this.state.hakiPoints++;
    }
    this.gainExp(p, 2);
    this.state.dirty = true;
    return true;
  }

  cheerLowest(): boolean {
    const candidates = this.residents().filter(
      (p) => p.state !== 'inside' && p.state !== 'sleep' && p.state !== 'work',
    );
    if (!candidates.length) return false;
    const target = candidates.reduce((a, b) => (a.energy <= b.energy ? a : b));
    return this.cheer(target.id);
  }

  build(plotIndex: number, kind: FacilityKind): { ok: boolean; reason: string } {
    const s = this.state;
    const plot = s.plots[plotIndex];
    const def = FACILITIES[kind];
    if (!plot || plot.kind || plotIndex === PLAZA_INDEX) return { ok: false, reason: 'そこには建てられない' };
    if (s.rank < def.unlockRank) return { ok: false, reason: `ランク${def.unlockRank}で解放される` };
    if (s.money < def.cost[0]) return { ok: false, reason: `資金が足りない（${yen(def.cost[0])}必要）` };
    s.money -= def.cost[0];
    s.ledger.build += def.cost[0];
    plot.kind = kind;
    plot.level = 1;
    plot.inside = [];
    plot.queue = [];
    this.buildFx(plot);
    this.ev.onSe('build');
    this.addNews(`${def.name}が新しく建ちました！`);
    this.ev.onToast(`${def.name}を建てた！`);
    this.refreshJobs();
    this.checkRank();
    s.dirty = true;
    return { ok: true, reason: '' };
  }

  upgrade(plotIndex: number): { ok: boolean; reason: string } {
    const s = this.state;
    const plot = s.plots[plotIndex];
    if (!plot?.kind) return { ok: false, reason: '施設がない' };
    if (plot.level >= 3) return { ok: false, reason: 'すでに最大レベル' };
    if (plot.level === 2 && s.rank < 3) return { ok: false, reason: 'Lv3改築はランク3で解放' };
    const def = FACILITIES[plot.kind];
    const cost = def.cost[plot.level];
    if (s.money < cost) return { ok: false, reason: `資金が足りない（${yen(cost)}必要）` };
    s.money -= cost;
    s.ledger.build += cost;
    plot.level++;
    this.promoteQueue(plot);
    this.buildFx(plot);
    this.ev.onSe('build');
    this.addNews(`${def.name}がLv${plot.level}に改築されました！`);
    this.ev.onToast(`${def.name}がLv${plot.level}になった！`);
    this.refreshJobs();
    this.checkRank();
    s.dirty = true;
    return { ok: true, reason: '' };
  }

  demolish(plotIndex: number): { ok: boolean; reason: string } {
    const s = this.state;
    const plot = s.plots[plotIndex];
    if (!plot?.kind || plotIndex === PLAZA_INDEX) return { ok: false, reason: '取り壊せる施設がない' };
    const def = FACILITIES[plot.kind];
    const refund = Math.floor(def.cost[0] * 0.3);
    // send everyone out
    for (const person of s.people) {
      if (person.targetPlot === plotIndex || person.homePlot === plotIndex || person.workPlot === plotIndex) {
        this.releaseReservation(person);
        if (person.state === 'inside' || person.state === 'queue' || person.state === 'sit' ||
            person.state === 'work' || person.state === 'staff' || person.state === 'sleep') {
          const door = plotDoor(plot);
          person.x = door.x;
          person.y = door.y;
          person.state = 'idle';
          person.wait = 0.5;
        }
        if (person.targetPlot === plotIndex) person.targetPlot = -1;
        if (person.workPlot === plotIndex) {
          person.workPlot = -1;
          person.job = pick(FREE_JOBS);
        }
        if (person.homePlot === plotIndex) person.homePlot = -1;
      }
    }
    // reassign homeless residents to houses with vacancy
    const houses = s.plots.filter((q) => q.kind === 'house' && q.index !== plotIndex);
    for (const person of this.residents()) {
      if (person.homePlot >= 0) continue;
      const occupancy = (idx: number) => this.residents().filter((r) => r.homePlot === idx).length;
      const home = houses.find((q) => occupancy(q.index) < FACILITIES.house.capacity[q.level - 1]);
      person.homePlot = home ? home.index : (houses[0]?.index ?? -1);
    }
    plot.kind = null;
    plot.level = 1;
    plot.inside = [];
    plot.queue = [];
    plot.reserved = 0;
    s.money += refund;
    this.buildFx(plot);
    this.ev.onSe('build');
    this.addNews(`${def.name}を取り壊しました（${yen(refund)}返金）`);
    this.ev.onToast(`${def.name}を取り壊した（${yen(refund)}返金）`);
    this.refreshJobs();
    s.dirty = true;
    return { ok: true, reason: '' };
  }

  pickPlot(x: number, y: number): number {
    for (const plot of this.state.plots) {
      if (x >= plot.x && x < plot.x + PLOT_W && y >= plot.y && y < plot.y + PLOT_H) {
        return plot.index;
      }
    }
    return -1;
  }

  pick(x: number, y: number): { type: 'person' | 'plot' | 'none'; id: number } {
    const visible = this.state.people
      .filter((p) => p.state !== 'inside' && p.state !== 'sleep' && p.state !== 'work')
      .sort((a, b) => b.y - a.y);
    for (const p of visible) {
      if (Math.abs(p.x - x) < 9 && y > p.y - 20 && y < p.y + 4) {
        return { type: 'person', id: p.id };
      }
    }
    for (const plot of this.state.plots) {
      if (x >= plot.x && x < plot.x + PLOT_W && y >= plot.y && y < plot.y + PLOT_H) {
        return { type: 'plot', id: plot.index };
      }
    }
    return { type: 'none', id: -1 };
  }

  reset() {
    try {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem(SAVE_KEY_V1);
    } catch { /* ignore */ }
    this.state = freshState();
    this.pendingArrivals = 0;
    this.refreshJobs();
    this.planVisitors();
    this.save();
  }

  // ---------- helpers ----------
  private addNews(msg: string) {
    this.state.news.unshift(msg);
    if (this.state.news.length > 14) this.state.news.length = 14;
  }
  private say(p: Person, text: string, icon: string, dur = 2.4) {
    p.bubble = text;
    p.bubbleIcon = icon;
    p.bubbleT = dur;
  }
  private float(x: number, y: number, text: string, color: string) {
    if (this.state.floats.length > 24) this.state.floats.shift();
    this.state.floats.push({ x, y, text, color, life: 1.6, maxLife: 1.6 });
  }
  private burst(x: number, y: number, kind: 'heart' | 'spark' | 'confetti', n: number) {
    const cols = ['#f2506e', '#ffd94d', '#43a95c', '#3a7bd5', '#ef7fae', '#f07f3c'];
    for (let i = 0; i < n; i++) {
      this.state.particles.push({
        x: x + rand(-4, 4), y: y + rand(-2, 2),
        vx: rand(-14, 14), vy: rand(-26, -8),
        life: rand(0.7, 1.3), maxLife: 1.3,
        color: pick(cols), size: kind === 'confetti' ? 2 : 2,
        kind: kind === 'heart' ? 'heart' : kind === 'confetti' ? 'confetti' : 'spark',
        rot: rand(0, 6),
      });
    }
  }
  private buildFx(plot: Plot) {
    const cx = plot.x + PLOT_W / 2;
    const cy = plot.y + PLOT_H - 8;
    for (let i = 0; i < 22; i++) {
      this.state.particles.push({
        x: plot.x + rand(4, PLOT_W - 4), y: cy + rand(-6, 4),
        vx: rand(-8, 8), vy: rand(-30, -6),
        life: rand(0.5, 1), maxLife: 1,
        color: pick(['#d8c9a8', '#b8a888', '#fff6e8']), size: 2, kind: 'spark', rot: 0,
      });
    }
    this.burst(cx, plot.y + 24, 'confetti', 14);
  }
  private gainExp(p: Person, n: number) {
    if (p.visitor || p.level >= 10) return;
    p.exp += n;
    const need = 6 + p.level * 4;
    if (p.exp >= need) {
      p.exp -= need;
      p.level++;
      this.float(p.x, p.y - 24, `Lv${p.level}！`, '#ffd94d');
      this.burst(p.x, p.y - 14, 'spark', 10);
      this.say(p, 'レベルアップ！', 'star', 2.2);
      this.ev.onSe('levelUp');
      if (p.level >= 5) this.addNews(`${p.name}さんがLv${p.level}になりました！`);
    }
  }

  // ---------- jobs ----------
  private refreshJobs() {
    const s = this.state;
    // clear assignments whose plot no longer matches
    for (const p of this.residents()) {
      if (p.workPlot >= 0) {
        const plot = s.plots[p.workPlot];
        if (!plot?.kind || !FACILITIES[plot.kind].staffJob) {
          p.workPlot = -1;
          p.job = pick(FREE_JOBS);
        }
      }
    }
    // slots: office = capacity, other staffed facilities = 1
    const slots: { plot: number; job: string; cap: number }[] = [];
    for (const plot of s.plots) {
      if (!plot.kind) continue;
      const def = FACILITIES[plot.kind];
      if (!def.staffJob) continue;
      slots.push({
        plot: plot.index, job: def.staffJob,
        cap: plot.kind === 'office' ? def.capacity[plot.level - 1] : 1,
      });
    }
    const assigned = new Map<number, number>();
    for (const p of this.residents()) {
      if (p.workPlot >= 0) assigned.set(p.workPlot, (assigned.get(p.workPlot) ?? 0) + 1);
    }
    // keep at most ~60% of residents employed so the town stays lively
    const maxEmployed = Math.max(2, Math.floor(this.population() * 0.65));
    let employed = [...assigned.values()].reduce((a, b) => a + b, 0);
    for (const slot of slots) {
      while ((assigned.get(slot.plot) ?? 0) < slot.cap && employed < maxEmployed) {
        const candidate = this.residents().find((p) => p.workPlot < 0);
        if (!candidate) break;
        candidate.workPlot = slot.plot;
        candidate.job = slot.job;
        assigned.set(slot.plot, (assigned.get(slot.plot) ?? 0) + 1);
        employed++;
      }
    }
  }

  private planVisitors() {
    const s = this.state;
    const event = isEventDay(s.month, s.day) ? 3 : 0;
    s.visitorsPlanned = Math.min(
      12,
      2 + Math.floor(s.reputation / 20) + Math.floor(this.publicAppeal() / 16) + event,
    );
    s.visitorsSpawned = 0;
  }

  private spawnVisitor() {
    const s = this.state;
    if (s.people.length >= POP_CAP + 12) return;
    const used = new Set(this.residents().map((p) => p.name));
    const p = makePerson(s.nextId++, true, used, -8, BUS_STOP.y + rand(-2, 2));
    p.state = 'arrive';
    p.tx = BUS_STOP.x + 14;
    p.ty = BUS_STOP.y;
    s.people.push(p);
    s.visitorsSpawned++;
    s.totalVisitors++;
  }

  private spawnResident() {
    const s = this.state;
    const used = new Set(this.residents().map((p) => p.name));
    const p = makePerson(s.nextId++, false, used, -8, BUS_STOP.y);
    // assign home with vacancy
    const houses = s.plots.filter((q) => q.kind === 'house');
    const occupancy = (idx: number) => this.residents().filter((r) => r.homePlot === idx).length;
    const home = houses.find((q) => occupancy(q.index) < FACILITIES.house.capacity[q.level - 1]);
    p.homePlot = home ? home.index : (houses[0]?.index ?? 8);
    p.state = 'arrive';
    p.tx = BUS_STOP.x + 16;
    p.ty = BUS_STOP.y;
    p.satisfaction = 65;
    s.people.push(p);
    this.say(p, '引っ越してきました！', 'house', 3);
    this.addNews(`${p.name}さんが町に引っ越してきました！`);
    this.ev.onToast(`${p.name}さんが引っ越してきた！人口${this.population()}人`);
    this.refreshJobs();
    s.dirty = true;
  }

  // ---------- movement ----------
  private blockedAt(x: number, y: number, self: Person): boolean {
    if (self.state !== 'arrive' && (x < 4 || x > W - 4)) return true;
    if (y < 26 || y > H - 3) return true;
    // fountain
    const fdx = x - FOUNTAIN.x;
    const fdy = (y - (FOUNTAIN.y + 6)) * 2.2;
    if (fdx * fdx + fdy * fdy < 19 * 19) return true;
    for (const plot of this.state.plots) {
      if (!plot.kind || plot.kind === 'park') continue;
      if (plot.index === self.targetPlot && (self.state === 'toFacility' || self.state === 'queue')) {
        // allow approaching own target door area
        const door = plotDoor(plot);
        if (Math.abs(x - door.x) < 16 && y > door.y - 8) continue;
      }
      const f = plotFoot(plot);
      if (x > f.x - 2 && x < f.x + f.w + 2 && y > f.y - 1 && y < f.y + f.h + 2) return true;
    }
    return false;
  }

  private moveToward(p: Person, dt: number): boolean {
    // advance through path waypoints
    while (p.pathIdx < p.path.length - 1) {
      const wp = p.path[p.pathIdx];
      if (Math.hypot(wp.x - p.x, wp.y - p.y) < 3) p.pathIdx++;
      else break;
    }
    const target = p.path[p.pathIdx] ?? { x: p.tx, y: p.ty };
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 2.2) {
      p.moving = false;
      return true;
    }
    const step = Math.min(dist, p.speed * dt);
    const nx = p.x + (dx / dist) * step;
    const ny = p.y + (dy / dist) * step;
    p.moving = true;
    p.animT += dt;
    if (Math.abs(dx) > Math.abs(dy) * 0.7) {
      p.dir = 'side';
      p.flip = dx < 0;
    } else {
      p.dir = dy < 0 ? 'up' : 'down';
      p.flip = false;
    }
    if (!this.blockedAt(nx, ny, p)) {
      p.x = nx; p.y = ny;
    } else if (!this.blockedAt(nx, p.y, p)) {
      p.x = nx;
    } else if (!this.blockedAt(p.x, ny, p)) {
      p.y = ny;
    } else {
      // slide perpendicular
      const px = p.x + (-dy / dist) * step;
      const py = p.y + (dx / dist) * step;
      if (!this.blockedAt(px, py, p)) {
        p.x = px; p.y = py;
      }
    }
    // stuck detection
    p.stuckT += dt;
    if (p.stuckT > 1.6) {
      const moved = Math.hypot(p.x - p.lastX, p.y - p.lastY);
      p.stuckT = 0;
      p.lastX = p.x;
      p.lastY = p.y;
      if (moved < 2 && Math.hypot(p.tx - p.x, p.ty - p.y) > 6) {
        // give up this target; caller re-decides via idle
        this.releaseReservation(p);
        p.state = 'idle';
        p.wait = 0.4;
        p.targetPlot = -1;
        p.moving = false;
        return false;
      }
    }
    return p.pathIdx >= p.path.length - 1 && Math.hypot(p.tx - p.x, p.ty - p.y) < 2.6;
  }

  private gridCache: { key: string; blocked: boolean[] } | null = null;
  private static CELL = 8;
  private static COLS = Math.ceil(W / 8);
  private static ROWS = Math.ceil(H / 8);

  private grid(): boolean[] {
    const key = this.state.plots.map((q) => q.kind ?? '-').join(',');
    if (this.gridCache?.key === key) return this.gridCache.blocked;
    const { CELL, COLS, ROWS } = Engine;
    const blocked = new Array<boolean>(COLS * ROWS).fill(false);
    const probe = { state: 'walk', targetPlot: -1 } as Person;
    for (let cy = 0; cy < ROWS; cy++) {
      for (let cx = 0; cx < COLS; cx++) {
        const x = cx * CELL + CELL / 2;
        const y = cy * CELL + CELL / 2;
        blocked[cy * COLS + cx] = this.blockedAt(x, y, probe);
      }
    }
    this.gridCache = { key, blocked };
    return blocked;
  }

  private findPath(sx: number, sy: number, tx: number, ty: number): { x: number; y: number }[] {
    const { CELL, COLS, ROWS } = Engine;
    const blocked = this.grid();
    const cellOf = (x: number, y: number) => ({
      cx: clamp(Math.floor(x / CELL), 0, COLS - 1),
      cy: clamp(Math.floor(y / CELL), 0, ROWS - 1),
    });
    const start = cellOf(sx, sy);
    let goal = cellOf(tx, ty);
    if (blocked[goal.cy * COLS + goal.cx]) {
      // nearest free cell around the goal
      outer: for (let r = 1; r <= 3; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const cx = goal.cx + dx;
            const cy = goal.cy + dy;
            if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) continue;
            if (!blocked[cy * COLS + cx]) {
              goal = { cx, cy };
              break outer;
            }
          }
        }
      }
    }
    const startIdx = start.cy * COLS + start.cx;
    const goalIdx = goal.cy * COLS + goal.cx;
    if (startIdx === goalIdx) return [{ x: tx, y: ty }];
    const open = new Set<number>([startIdx]);
    const came = new Map<number, number>();
    const gScore = new Map<number, number>([[startIdx, 0]]);
    const h = (i: number) => {
      const cx = i % COLS;
      const cy = Math.floor(i / COLS);
      return Math.abs(cx - goal.cx) + Math.abs(cy - goal.cy);
    };
    const fScore = new Map<number, number>([[startIdx, h(startIdx)]]);
    let guard = 0;
    while (open.size && guard++ < 4000) {
      let current = -1;
      let best = Infinity;
      for (const i of open) {
        const f = fScore.get(i) ?? Infinity;
        if (f < best) {
          best = f;
          current = i;
        }
      }
      if (current === goalIdx) {
        const cells: number[] = [current];
        let c = current;
        while (came.has(c)) {
          c = came.get(c)!;
          cells.push(c);
        }
        cells.reverse();
        const pts = cells.slice(1).map((i) => ({
          x: (i % COLS) * CELL + CELL / 2,
          y: Math.floor(i / COLS) * CELL + CELL / 2,
        }));
        // simplify collinear runs
        const simplified: { x: number; y: number }[] = [];
        for (let i = 0; i < pts.length; i++) {
          const prev = simplified[simplified.length - 1];
          const next = pts[i + 1];
          if (prev && next &&
              Math.sign(pts[i].x - prev.x) === Math.sign(next.x - pts[i].x) &&
              Math.sign(pts[i].y - prev.y) === Math.sign(next.y - pts[i].y)) {
            continue;
          }
          simplified.push(pts[i]);
        }
        simplified.push({ x: tx, y: ty });
        return simplified;
      }
      open.delete(current);
      const cx = current % COLS;
      const cy = Math.floor(current / COLS);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
        const ni = ny * COLS + nx;
        if (blocked[ni] && ni !== goalIdx) continue;
        const tentative = (gScore.get(current) ?? Infinity) + 1;
        if (tentative < (gScore.get(ni) ?? Infinity)) {
          came.set(ni, current);
          gScore.set(ni, tentative);
          fScore.set(ni, tentative + h(ni));
          open.add(ni);
        }
      }
    }
    return [{ x: tx, y: ty }]; // fallback: direct
  }

  private walkTo(p: Person, x: number, y: number, state: Person['state']) {
    p.tx = clamp(x, 5, W - 5);
    p.ty = clamp(y, 28, H - 4);
    p.path = this.findPath(p.x, p.y, p.tx, p.ty);
    p.pathIdx = 0;
    p.state = state;
    p.stuckT = 0;
    p.lastX = p.x;
    p.lastY = p.y;
  }

  // ---------- AI ----------
  private openFacilities(): Plot[] {
    return this.state.plots.filter(
      (p) => p.kind && FACILITIES[p.kind].publicUse,
    );
  }

  private chooseFacility(p: Person): Plot | null {
    const s = this.state;
    const evening = s.dayT >= 0.52;
    const candidates = this.openFacilities().filter((plot) => {
      const def = FACILITIES[plot.kind!];
      const price = def.price[plot.level - 1];
      if (price > p.budget) return false;
      if (!p.visitor && price > 0 && p.paidVisitsToday >= 1) return false;
      if (plot.queue.length >= 3 && plot.inside.length >= def.capacity[plot.level - 1]) return false;
      return true;
    });
    if (!candidates.length) return null;
    let total = 0;
    const weights = candidates.map((plot) => {
      const def = FACILITIES[plot.kind!];
      const door = plotDoor(plot);
      const dist = Math.hypot(door.x - p.x, door.y - p.y);
      let w = this.appealOf(plot) * 2.2 - dist / 26 - plot.queue.length * 2.4;
      if (plot.kind === 'sentou' && evening) w += 5;
      if (plot.kind === 'cafe' && s.dayT < 0.3) w += 2;
      if (plot.kind === 'arcade' && p.visitor) w += 3;
      if (p.visitor && def.price[plot.level - 1] > 0) w += 2.5;
      if (!p.visitor && def.price[plot.level - 1] > 0) w -= 1.5;
      if (p.lastKind === plot.kind) w -= 3;
      if (isEventDay(s.month, s.day)) w += 1.5;
      w = Math.max(0.4, w);
      total += w;
      return w;
    });
    let r = Math.random() * total;
    for (let i = 0; i < candidates.length; i++) {
      r -= weights[i];
      if (r <= 0) return candidates[i];
    }
    return candidates[candidates.length - 1];
  }

  private goFacility(p: Person, plot: Plot) {
    p.targetPlot = plot.index;
    const door = plotDoor(plot);
    if (plot.kind === 'park') {
      // head to a bench or open spot inside the park
      const benches = parkBenches(plot.level);
      const taken = new Set(
        this.state.people
          .filter((q) => (q.state === 'sit' || q.state === 'toBench') && q.targetPlot === plot.index && q.id !== p.id)
          .map((q) => `${q.benchX},${q.benchY}`),
      );
      const free = benches.filter(([bx, by]) => !taken.has(`${plot.x + bx},${plot.y + by}`));
      if (free.length) {
        const [bx, by] = pick(free);
        p.benchX = plot.x + bx;
        p.benchY = plot.y + by;
        this.walkTo(p, p.benchX, p.benchY + 1, 'toBench');
        return;
      }
    }
    this.walkTo(p, door.x + rand(-3, 3), door.y, 'toFacility');
    if (Math.random() < 0.4) {
      this.say(p, '', FACILITIES[plot.kind!].icon, 1.6);
    }
  }

  private decideNext(p: Person) {
    const s = this.state;
    const t = s.dayT;
    if (p.visitor) {
      if (p.visitsToday >= 3 || t > 0.66 || p.budget < 60) {
        this.leaveTown(p);
        return;
      }
      const plot = this.chooseFacility(p);
      if (plot) {
        this.goFacility(p, plot);
      } else if (p.visitsToday > 0) {
        this.leaveTown(p);
      } else {
        this.wander(p);
      }
      return;
    }
    // resident
    if (t >= 0.74 || t < 0.05) {
      this.goHome(p);
      return;
    }
    const workPlot = p.workPlot >= 0 ? s.plots[p.workPlot] : null;
    if (workPlot?.kind === 'office' && t >= 0.13 && t < 0.52 && !p.workedToday) {
      p.targetPlot = workPlot.index;
      const door = plotDoor(workPlot);
      this.walkTo(p, door.x, door.y, 'toWork');
      return;
    }
    if (workPlot?.kind && workPlot.kind !== 'office' && t >= 0.11 && t < 0.68) {
      // staff post beside the door
      p.targetPlot = workPlot.index;
      const door = plotDoor(workPlot);
      this.walkTo(p, door.x + 15, door.y - 1, 'staff');
      p.wait = rand(6, 12);
      return;
    }
    if (t < 0.68 && Math.random() < 0.72) {
      const plot = this.chooseFacility(p);
      if (plot) {
        this.goFacility(p, plot);
        return;
      }
    }
    this.wander(p);
  }

  private wander(p: Person) {
    const spots: [number, number][] = [
      [FOUNTAIN.x - 26, FOUNTAIN.y + 16], [FOUNTAIN.x + 26, FOUNTAIN.y + 16],
      [FOUNTAIN.x, FOUNTAIN.y + 26], [60, 148], [260, 148], [160, 74],
      [40, 74], [280, 74], [160, 196], [96, 196], [224, 196],
    ];
    const [x, y] = pick(spots);
    this.walkTo(p, x + rand(-10, 10), y + rand(-3, 3), 'walk');
    if (Math.random() < 0.3) {
      this.say(p, pick(p.visitor ? VISITOR_PHRASES : PHRASES), '', 2.6);
    }
  }

  private goHome(p: Person) {
    const home = this.state.plots[p.homePlot];
    if (!home?.kind) {
      this.wander(p);
      return;
    }
    p.targetPlot = home.index;
    const door = plotDoor(home);
    this.walkTo(p, door.x, door.y, 'goHome');
    if (Math.random() < 0.35) this.say(p, 'そろそろ帰ろう', 'sleep', 2);
  }

  private leaveTown(p: Person) {
    p.targetPlot = -1;
    p.state = 'leave';
    p.tx = -10;
    p.ty = BUS_STOP.y;
    if (p.visitsToday > 0 && !p.gaveUpToday && Math.random() < 0.5) {
      this.say(p, pick(VISITOR_PHRASES), 'heart', 2.4);
    }
  }

  private releaseReservation(p: Person) {
    if (p.reservedPlot >= 0) {
      const plot = this.state.plots[p.reservedPlot];
      if (plot) plot.reserved = Math.max(0, plot.reserved - 1);
      p.reservedPlot = -1;
    }
  }

  private promoteQueue(plot: Plot) {
    if (!plot.kind) return;
    const def = FACILITIES[plot.kind];
    let free = def.capacity[plot.level - 1] - plot.inside.length - plot.reserved;
    while (free > 0 && plot.queue.length) {
      const nextId = plot.queue.shift()!;
      const next = this.state.people.find((q) => q.id === nextId);
      if (!next || next.state !== 'queue') continue;
      plot.reserved++;
      next.reservedPlot = plot.index;
      next.targetPlot = plot.index;
      const d = plotDoor(plot);
      this.walkTo(next, d.x, d.y, 'toFacility');
      free--;
    }
    this.positionQueue(plot);
  }

  private arriveFacility(p: Person) {
    const plot = this.state.plots[p.targetPlot];
    if (!plot?.kind) {
      p.state = 'idle';
      p.wait = 0.5;
      return;
    }
    const def = FACILITIES[plot.kind];
    const price = def.price[plot.level - 1];
    if (price > p.budget) {
      this.releaseReservation(p);
      p.gaveUpToday = true;
      this.say(p, 'お金が足りない…', '', 1.8);
      p.targetPlot = -1;
      p.state = 'idle';
      p.wait = 0.6;
      this.promoteQueue(plot);
      return;
    }
    if (p.reservedPlot === plot.index || plot.inside.length + plot.reserved < def.capacity[plot.level - 1]) {
      this.enterFacility(p, plot);
    } else if (plot.queue.length < 3) {
      plot.queue.push(p.id);
      p.state = 'queue';
      p.wait = 9;
      this.positionQueue(plot);
      if (Math.random() < 0.5) this.say(p, 'まだかな…', '', 1.8);
    } else {
      p.gaveUpToday = true;
      if (!p.visitor) p.satisfaction = clamp(p.satisfaction - 3, 0, 100);
      this.say(p, '混んでるなあ', '', 1.8);
      p.targetPlot = -1;
      p.state = 'idle';
      p.wait = 0.6;
    }
  }

  private positionQueue(plot: Plot) {
    const door = plotDoor(plot);
    const offsets = [-15, 15, -25];
    plot.queue.forEach((id, i) => {
      const q = this.state.people.find((r) => r.id === id);
      if (q) {
        q.tx = door.x + offsets[i % offsets.length];
        q.ty = door.y + 1;
      }
    });
  }

  private enterFacility(p: Person, plot: Plot) {
    const def = FACILITIES[plot.kind!];
    this.releaseReservation(p);
    p.paidPrice = def.price[plot.level - 1];
    plot.inside.push(p.id);
    p.state = 'inside';
    p.insideTimer = def.staySec * rand(0.85, 1.3);
    p.moving = false;
    const door = plotDoor(plot);
    p.x = door.x;
    p.y = door.y;
  }

  private exitFacility(p: Person, plot: Plot) {
    const s = this.state;
    const def = FACILITIES[plot.kind!];
    plot.inside = plot.inside.filter((id) => id !== p.id);
    const door = plotDoor(plot);
    p.x = door.x + rand(-4, 4);
    p.y = door.y;
    p.dir = 'down';
    p.visitsToday++;
    p.lastKind = plot.kind!;
    plot.usedToday = true;
    plot.totalVisitors++;
    s.kindsUsedToday.add(plot.kind!);
    const price = p.paidPrice;
    p.paidPrice = 0;
    if (price > 0) {
      p.budget -= price;
      p.paidVisitsToday++;
      s.money += price;
      s.ledger.sales += price;
      s.totalSales += price;
      plot.totalSales += price;
      s.paidVisitToday = true;
      this.float(door.x, door.y - 22, `+${yen(price)}`, '#ffe98a');
      this.ev.onSe('coin');
    }
    p.satisfaction = clamp(p.satisfaction + def.satGain, 0, 100);
    p.energy = clamp(p.energy + 10, 0, 100);
    if (plot.kind === 'shop') p.bagT = 14;
    if (Math.random() < 0.65) {
      this.burst(p.x, p.y - 14, 'heart', 2);
      this.say(p, '', 'heart', 1.5);
    }
    if (!p.visitor) this.gainExp(p, 1);
    p.targetPlot = -1;
    p.state = 'idle';
    p.wait = rand(0.4, 1.2);
    this.promoteQueue(plot);
    s.dirty = true;
  }

  // ---------- main update ----------
  update(dt: number) {
    const s = this.state;
    if (dt <= 0) return;
    s.time += dt;
    const prevT = s.dayT;
    s.dayT += dt / DAY_SECONDS;
    if (s.dayT >= 1) {
      s.dayT -= 1;
      this.dailyClose();
    }
    // morning arrivals
    if (prevT < 0.08 && s.dayT >= 0.08 && this.pendingArrivals > 0) {
      while (this.pendingArrivals > 0) {
        this.pendingArrivals--;
        this.spawnResident();
      }
    }
    // visitor spawning spread over the morning
    if (s.dayT >= 0.14 && s.dayT < 0.62) {
      const expected = Math.floor(s.visitorsPlanned * clamp((s.dayT - 0.14) / 0.36, 0, 1));
      const concurrent = s.people.filter((p) => p.visitor).length;
      if (s.visitorsSpawned < expected && concurrent < 12) this.spawnVisitor();
    }
    // clouds
    for (const c of s.clouds) {
      c.x += c.v * dt;
      if (c.x > W + 40) c.x = -40;
    }
    this.updateAmbient(dt);
    this.updatePeople(dt);
    // particles & floats
    for (const pt of s.particles) {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.kind === 'confetti') pt.vy += 26 * dt;
      if (pt.kind === 'petal' || pt.kind === 'leaf') {
        pt.x += Math.sin(s.time * 2 + pt.rot) * 6 * dt;
        pt.vy = Math.min(pt.vy + 4 * dt, 9);
      }
      if (pt.kind === 'snow') pt.x += Math.sin(s.time * 1.5 + pt.rot) * 4 * dt;
    }
    s.particles = s.particles.filter((pt) => pt.life > 0 && pt.y < H + 6);
    for (const f of s.floats) {
      f.life -= dt;
      f.y -= 9 * dt;
    }
    s.floats = s.floats.filter((f) => f.life > 0);
  }

  private updateAmbient(dt: number) {
    const s = this.state;
    this.ambientT -= dt;
    if (this.ambientT > 0 || s.particles.length > 90) return;
    this.ambientT = 0.22;
    const season = seasonOf(s.month);
    if (season === 'spring') {
      s.particles.push({
        x: rand(0, W), y: -2, vx: rand(-3, 5), vy: rand(4, 8),
        life: rand(4, 7), maxLife: 7, color: pick(['#f7c3d4', '#f2a7c3', '#fde3ec']),
        size: 2, kind: 'petal', rot: rand(0, 6),
      });
    } else if (season === 'autumn') {
      s.particles.push({
        x: rand(0, W), y: -2, vx: rand(-4, 4), vy: rand(5, 9),
        life: rand(4, 6), maxLife: 6, color: pick(['#e08a3c', '#c96a2e', '#f2b83b']),
        size: 2, kind: 'leaf', rot: rand(0, 6),
      });
    } else if (season === 'winter') {
      s.particles.push({
        x: rand(0, W), y: -2, vx: rand(-2, 2), vy: rand(6, 11),
        life: rand(4, 7), maxLife: 7, color: '#ffffff',
        size: Math.random() < 0.3 ? 2 : 1, kind: 'snow', rot: rand(0, 6),
      });
    } else if (s.dayT > 0.72) {
      // summer fireflies
      s.particles.push({
        x: rand(10, W - 10), y: rand(90, 200), vx: rand(-4, 4), vy: rand(-3, 1),
        life: rand(1.5, 3), maxLife: 3, color: '#d8f29a',
        size: 1, kind: 'spark', rot: 0,
      });
    }
  }

  private updatePeople(dt: number) {
    const s = this.state;
    const t = s.dayT;
    for (const p of [...s.people]) {
      if (p.bubbleT > 0) p.bubbleT -= dt;
      if (p.boostT > 0) p.boostT -= dt;
      if (p.cheerCooldown > 0) p.cheerCooldown -= dt;
      if (p.bagT > 0) p.bagT -= dt;
      if (!p.visitor) p.energy = clamp(p.energy - dt * 0.35, 0, 100);

      switch (p.state) {
        case 'idle': {
          p.moving = false;
          p.wait -= dt;
          if (p.wait <= 0) this.decideNext(p);
          break;
        }
        case 'walk':
        case 'arrive': {
          if (this.moveToward(p, dt)) {
            p.state = 'idle';
            p.wait = rand(0.5, 2);
            if (p.visitor && Math.random() < 0.4) this.say(p, '', 'sparkle', 1.6);
          }
          break;
        }
        case 'leave': {
          p.tx = -12;
          p.ty = BUS_STOP.y;
          const dx = p.tx - p.x;
          const dy = p.ty - p.y;
          const dist = Math.hypot(dx, dy);
          p.moving = true;
          p.animT += dt;
          p.dir = 'side';
          p.flip = dx < 0;
          p.x += (dx / dist) * p.speed * dt;
          p.y += (dy / dist) * p.speed * dt;
          if (p.x < -8) {
            if (p.visitsToday > 0 && !p.gaveUpToday) s.satisfiedVisitorsToday++;
            s.people = s.people.filter((q) => q.id !== p.id);
          }
          break;
        }
        case 'toFacility': {
          if (this.moveToward(p, dt)) this.arriveFacility(p);
          break;
        }
        case 'queue': {
          const plot = s.plots[p.targetPlot];
          if (!plot?.kind) {
            p.state = 'idle';
            p.wait = 0.4;
            break;
          }
          // shuffle toward queue spot
          const dist = Math.hypot(p.tx - p.x, p.ty - p.y);
          if (dist > 2) this.moveToward(p, dt);
          else p.moving = false;
          p.dir = 'up';
          p.wait -= dt;
          if (p.wait <= 0) {
            plot.queue = plot.queue.filter((id) => id !== p.id);
            this.positionQueue(plot);
            p.gaveUpToday = true;
            if (!p.visitor) p.satisfaction = clamp(p.satisfaction - 2, 0, 100);
            this.say(p, 'あきらめよう…', '', 1.8);
            p.targetPlot = -1;
            p.state = 'idle';
            p.wait = 0.8;
          }
          break;
        }
        case 'inside': {
          p.insideTimer -= dt;
          if (p.insideTimer <= 0) {
            const plot = s.plots[p.targetPlot];
            if (plot?.kind) this.exitFacility(p, plot);
            else {
              p.state = 'idle';
              p.wait = 0.5;
            }
          }
          break;
        }
        case 'toBench': {
          if (this.moveToward(p, dt)) {
            const plot = s.plots[p.targetPlot];
            if (plot?.kind === 'park') {
              const def = FACILITIES.park;
              if (plot.inside.length < def.capacity[plot.level - 1] + 2) {
                plot.inside.push(p.id);
                p.state = 'sit';
                p.insideTimer = def.staySec * rand(0.9, 1.4);
                p.dir = 'down';
                p.moving = false;
                if (Math.random() < 0.4) this.say(p, '', 'tree', 1.6);
              } else {
                p.state = 'idle';
                p.wait = 0.6;
                p.targetPlot = -1;
              }
            } else {
              p.state = 'idle';
              p.wait = 0.6;
            }
          }
          break;
        }
        case 'sit': {
          p.insideTimer -= dt;
          if (p.insideTimer <= 0) {
            const plot = s.plots[p.targetPlot];
            if (plot?.kind === 'park') {
              // park visit completes like a free facility visit
              plot.inside = plot.inside.filter((id) => id !== p.id);
              p.visitsToday++;
              p.lastKind = 'park';
              plot.usedToday = true;
              plot.totalVisitors++;
              s.kindsUsedToday.add('park');
              p.satisfaction = clamp(p.satisfaction + FACILITIES.park.satGain, 0, 100);
              p.energy = clamp(p.energy + 10, 0, 100);
              if (Math.random() < 0.6) this.burst(p.x, p.y - 14, 'heart', 2);
              if (!p.visitor) this.gainExp(p, 1);
            }
            p.targetPlot = -1;
            p.state = 'idle';
            p.wait = rand(0.4, 1);
          }
          break;
        }
        case 'toWork': {
          if (this.moveToward(p, dt)) {
            p.state = 'work';
            p.moving = false;
          }
          break;
        }
        case 'work': {
          if (t >= 0.52 || t < 0.1) {
            p.workedToday = true;
            const plot = s.plots[p.workPlot];
            if (plot) {
              const door = plotDoor(plot);
              p.x = door.x;
              p.y = door.y;
              this.float(door.x, door.y - 22, `+${yen(80)}`, '#a8dcf5');
            }
            this.gainExp(p, 1);
            p.state = 'idle';
            p.wait = rand(0.3, 1);
          }
          break;
        }
        case 'staff': {
          const dist = Math.hypot(p.tx - p.x, p.ty - p.y);
          if (dist > 2) this.moveToward(p, dt);
          else {
            p.moving = false;
            p.dir = 'down';
          }
          p.wait -= dt;
          if (t >= 0.68 || t < 0.08) {
            p.workedToday = true;
            this.float(p.x, p.y - 22, `+${yen(80)}`, '#a8dcf5');
            this.gainExp(p, 1);
            p.state = 'idle';
            p.wait = rand(0.3, 1);
          } else if (p.wait <= 0) {
            // short break: wander a little, then return via decideNext
            p.wait = rand(6, 12);
            if (Math.random() < 0.35) this.say(p, pick(['いらっしゃいませ', '今日もいい天気', 'がんばろう']), '', 2);
          }
          break;
        }
        case 'goHome': {
          if (this.moveToward(p, dt)) {
            p.state = 'sleep';
            p.moving = false;
            p.satisfaction = clamp(p.satisfaction + 5, 0, 100);
          }
          break;
        }
        case 'sleep': {
          if (t >= 0.06 && t < 0.5) {
            const home = s.plots[p.homePlot];
            if (home) {
              const door = plotDoor(home);
              p.x = door.x + rand(-4, 4);
              p.y = door.y;
            }
            p.dir = 'down';
            p.state = 'idle';
            p.wait = rand(0.2, 1.4);
            if (Math.random() < 0.3) this.say(p, 'おはよう！', 'sparkle', 1.8);
          }
          break;
        }
      }
    }
  }

  // ---------- daily / monthly close ----------
  private dailyClose() {
    const s = this.state;
    // force-end activities: visitors leave, queues clear, inside exits silently
    for (const plot of s.plots) {
      plot.inside = [];
      plot.queue = [];
      plot.reserved = 0;
      plot.usedToday = false;
    }
    s.people = s.people.filter((p) => !p.visitor);
    for (const p of s.people) {
      if (p.state === 'inside' || p.state === 'queue' || p.state === 'sit' || p.state === 'work' || p.state === 'staff') {
        p.state = 'idle';
        p.wait = rand(0.2, 1);
        p.targetPlot = -1;
        p.reservedPlot = -1;
        p.paidPrice = 0;
      }
    }
    // accounting
    const upkeep = this.upkeepPerDay();
    const subsidy = 300;
    const workers = this.residents().filter((p) => p.workedToday).length;
    const workIncome = workers * 80;
    s.money += subsidy + workIncome - upkeep;
    s.ledger.subsidy += subsidy;
    s.ledger.work += workIncome;
    s.ledger.upkeep += upkeep;
    // reputation
    const publicKinds = [...s.kindsUsedToday].filter((k) => FACILITIES[k].publicUse).length;
    const repGain = Math.min(4, publicKinds + s.satisfiedVisitorsToday + (s.paidVisitToday ? 1 : 0));
    s.reputation += repGain;
    if (s.paidVisitToday) s.hakiPoints += 2;
    // residents daily reset
    for (const p of this.residents()) {
      p.satisfaction = clamp(p.satisfaction - 1, 0, 100);
      p.budget = 500;
      p.paidVisitsToday = 0;
      p.visitsToday = 0;
      p.gaveUpToday = false;
      p.workedToday = false;
    }
    s.cheersToday = 0;
    s.paidVisitToday = false;
    s.satisfiedVisitorsToday = 0;
    s.kindsUsedToday = new Set();
    // population growth
    if (
      this.population() + this.pendingArrivals < Math.min(POP_CAP, this.housingCap()) &&
      this.avgSatisfaction() >= 50 &&
      s.hakiPoints >= this.hakiNeed()
    ) {
      s.hakiPoints -= this.hakiNeed();
      this.pendingArrivals++;
    }
    this.checkRank();
    // advance date
    const monthEnded = s.day >= DAYS_PER_MONTH;
    if (monthEnded) {
      const settlement: Settlement = {
        year: s.year, month: s.month,
        income: s.ledger.sales + s.ledger.work + s.ledger.subsidy,
        expense: s.ledger.build + s.ledger.upkeep,
        sales: s.ledger.sales, work: s.ledger.work, subsidy: s.ledger.subsidy,
        build: s.ledger.build, upkeep: s.ledger.upkeep,
        moneyStart: s.monthStartMoney, moneyEnd: s.money,
        popStart: s.monthStartPop, popEnd: this.population(),
        repStart: s.monthStartRep, repEnd: s.reputation,
      };
      s.ledger = { sales: 0, work: 0, subsidy: 0, build: 0, upkeep: 0 };
      s.day = 1;
      s.month++;
      if (s.month > MONTHS_PER_YEAR) {
        s.month = 1;
        s.year++;
        this.addNews(`${s.year}年目が始まりました！`);
      }
      s.monthStartMoney = s.money;
      s.monthStartPop = this.population();
      s.monthStartRep = s.reputation;
      this.ev.onSettlement(settlement);
    } else {
      s.day++;
    }
    // event announcement
    if (isEventDay(s.month, s.day) && ((s.month - 1) % 2) * DAYS_PER_MONTH + s.day === 7) {
      const key = `${s.year}-${s.month}-${s.day}`;
      if (s.eventAnnouncedFor !== key) {
        s.eventAnnouncedFor = key;
        const name = SEASON_EVENT[seasonOf(s.month)];
        this.ev.onBanner(name, '来訪者が増える2日間！広場がにぎわいます');
        this.addNews(`${name}が始まりました！来訪者が増えそうです`);
        this.celebrateFx();
      }
    } else if (Math.random() < 0.4) {
      this.addNews(pick(NEWS_FLAVOR));
    }
    this.planVisitors();
    this.refreshJobs();
    s.dirty = true;
    this.save();
  }

  private checkRank() {
    const s = this.state;
    while (s.rank < 4) {
      const next = RANKS[s.rank];
      const conds = this.rankConditions(next.rank);
      if (!conds.every((c) => c.ok)) break;
      s.rank = next.rank;
      this.ev.onBanner(
        `町のランク${s.rank}「${next.title}」になった！`,
        `解放: ${next.unlockText}`,
      );
      this.addNews(`町がランク${s.rank}「${next.title}」になりました！`);
      this.ev.onSe('fanfare');
      this.celebrateFx();
      s.dirty = true;
    }
  }

  private celebrateFx() {
    for (let i = 0; i < 5; i++) {
      const x = rand(40, W - 40);
      const y = rand(30, 90);
      this.burst(x, y, 'confetti', 16);
    }
    for (const p of this.residents().slice(0, 6)) {
      if (p.state !== 'sleep' && p.state !== 'inside' && p.state !== 'work') {
        this.say(p, 'やったー！', 'star', 2.4);
        this.burst(p.x, p.y - 14, 'heart', 3);
      }
    }
  }

  // ---------- save / load ----------
  save() {
    const s = this.state;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        v: 2,
        money: Math.round(s.money), reputation: s.reputation, rank: s.rank,
        year: s.year, month: s.month, day: s.day, dayT: s.dayT,
        plots: s.plots.map((p) => (p.kind ? { kind: p.kind, level: p.level, tv: p.totalVisitors, ts: p.totalSales } : null)),
        residents: this.residents().map((p) => ({
          name: p.name, job: p.job, homePlot: p.homePlot, workPlot: p.workPlot,
          level: p.level, exp: p.exp, satisfaction: Math.round(p.satisfaction),
          energy: Math.round(p.energy), hair: p.hair, skin: p.skin,
          workedToday: p.workedToday, paidVisitsToday: p.paidVisitsToday,
          visitsToday: p.visitsToday, budget: p.budget,
          clothes: p.clothes, pants: p.pants, style: p.style,
        })),
        hakiPoints: s.hakiPoints, ledger: s.ledger,
        monthStartMoney: s.monthStartMoney, monthStartPop: s.monthStartPop, monthStartRep: s.monthStartRep,
        news: s.news.slice(0, 14), nextId: s.nextId,
        totalVisitors: s.totalVisitors, totalSales: s.totalSales,
        pendingArrivals: this.pendingArrivals,
        daily: {
          visitorsPlanned: s.visitorsPlanned, visitorsSpawned: s.visitorsSpawned,
          paidVisitToday: s.paidVisitToday, cheersToday: s.cheersToday,
          satisfiedVisitorsToday: s.satisfiedVisitorsToday,
          kindsUsedToday: [...s.kindsUsedToday],
        },
      }));
      s.dirty = false;
    } catch {
      // storage unavailable: keep playing in memory
    }
  }

  private load(): GameState {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const data = JSON.parse(raw) as Record<string, unknown>;
        if (data.v === 2 && Array.isArray(data.plots) && Array.isArray(data.residents)) {
          return this.restoreV2(data);
        }
      }
    } catch {
      // broken v2: fall through to v1 / fresh
    }
    try {
      const rawV1 = localStorage.getItem(SAVE_KEY_V1);
      if (rawV1) {
        const data = JSON.parse(rawV1) as Record<string, unknown>;
        if (data.v === 1 && Array.isArray(data.residents) && data.residents.length) {
          return this.migrateV1(data);
        }
      }
    } catch {
      // fall through to fresh
    }
    return freshState();
  }

  private restoreV2(data: Record<string, unknown>): GameState {
    const s = freshState();
    const num = (v: unknown, d: number) =>
      typeof v === 'number' && Number.isFinite(v) ? v : d;
    s.money = num(data.money, 600);
    s.reputation = Math.max(0, Math.floor(num(data.reputation, 0)));
    s.rank = clamp(Math.floor(num(data.rank, 1)), 1, 4);
    s.year = Math.max(1, Math.floor(num(data.year, 1)));
    s.month = clamp(Math.floor(num(data.month, 1)), 1, MONTHS_PER_YEAR);
    s.day = clamp(Math.floor(num(data.day, 1)), 1, DAYS_PER_MONTH);
    s.dayT = clamp(num(data.dayT, 0.14), 0, 0.99);
    const savedPlots = data.plots as (Record<string, unknown> | null)[];
    s.plots.forEach((plot, i) => {
      const sp = savedPlots[i];
      if (i === PLAZA_INDEX) {
        plot.kind = null;
        return;
      }
      if (sp && typeof sp === 'object' && typeof sp.kind === 'string' &&
          (FACILITY_ORDER as string[]).includes(sp.kind)) {
        plot.kind = sp.kind as FacilityKind;
        plot.level = clamp(Math.floor(num(sp.level, 1)), 1, 3);
        plot.totalVisitors = Math.max(0, Math.floor(num(sp.tv, 0)));
        plot.totalSales = Math.max(0, Math.floor(num(sp.ts, 0)));
      } else {
        plot.kind = null;
        plot.level = 1;
      }
    });
    const used = new Set<string>();
    const savedResidents = (data.residents as Record<string, unknown>[]).slice(0, POP_CAP);
    s.people = savedResidents.map((sr, i) => {
      const p = makePerson(i + 1, false, used, 100 + (i % 6) * 18, 138 + Math.floor(i / 6) * 10);
      used.add(p.name);
      if (typeof sr.name === 'string') p.name = sr.name.slice(0, 10);
      if (typeof sr.job === 'string') p.job = sr.job.slice(0, 12);
      p.homePlot = clamp(Math.floor(num(sr.homePlot, 8)), 0, 11);
      p.workPlot = clamp(Math.floor(num(sr.workPlot, -1)), -1, 11);
      p.level = clamp(Math.floor(num(sr.level, 1)), 1, 10);
      p.exp = Math.max(0, num(sr.exp, 0));
      p.satisfaction = clamp(num(sr.satisfaction, 60), 0, 100);
      p.energy = clamp(num(sr.energy, 50), 0, 100);
      p.hair = clamp(Math.floor(num(sr.hair, 0)), 0, 7);
      p.skin = clamp(Math.floor(num(sr.skin, 0)), 0, 4);
      p.clothes = clamp(Math.floor(num(sr.clothes, 0)), 0, 15);
      p.pants = clamp(Math.floor(num(sr.pants, 0)), 0, 5);
      p.style = clamp(Math.floor(num(sr.style, 0)), 0, 7);
      p.workedToday = sr.workedToday === true;
      p.paidVisitsToday = clamp(Math.floor(num(sr.paidVisitsToday, 0)), 0, 3);
      p.visitsToday = clamp(Math.floor(num(sr.visitsToday, 0)), 0, 9);
      p.budget = clamp(num(sr.budget, 500), 0, 1000);
      if (s.dayT >= 0.74 || s.dayT < 0.05) p.state = 'sleep';
      return p;
    });
    if (!s.people.length) return freshState();
    s.hakiPoints = Math.max(0, Math.floor(num(data.hakiPoints, 0)));
    const ledger = data.ledger as Record<string, unknown> | undefined;
    if (ledger) {
      s.ledger = {
        sales: num(ledger.sales, 0), work: num(ledger.work, 0),
        subsidy: num(ledger.subsidy, 0), build: num(ledger.build, 0),
        upkeep: num(ledger.upkeep, 0),
      };
    }
    s.monthStartMoney = num(data.monthStartMoney, s.money);
    s.monthStartPop = Math.floor(num(data.monthStartPop, s.people.length));
    s.monthStartRep = Math.floor(num(data.monthStartRep, s.reputation));
    if (Array.isArray(data.news)) {
      s.news = data.news.filter((n): n is string => typeof n === 'string').slice(0, 14);
    }
    s.nextId = Math.max(s.people.length + 1, Math.floor(num(data.nextId, s.people.length + 1)));
    s.totalVisitors = Math.max(0, Math.floor(num(data.totalVisitors, 0)));
    s.totalSales = Math.max(0, Math.floor(num(data.totalSales, 0)));
    this.pendingArrivals = clamp(Math.floor(num(data.pendingArrivals, 0)), 0, 4);
    const daily = data.daily as Record<string, unknown> | undefined;
    if (daily && typeof daily === 'object') {
      s.visitorsPlanned = clamp(Math.floor(num(daily.visitorsPlanned, 0)), 0, 14);
      s.visitorsSpawned = clamp(Math.floor(num(daily.visitorsSpawned, 0)), 0, 14);
      s.paidVisitToday = daily.paidVisitToday === true;
      s.cheersToday = clamp(Math.floor(num(daily.cheersToday, 0)), 0, 6);
      s.satisfiedVisitorsToday = clamp(Math.floor(num(daily.satisfiedVisitorsToday, 0)), 0, 14);
      if (Array.isArray(daily.kindsUsedToday)) {
        s.kindsUsedToday = new Set(
          daily.kindsUsedToday.filter(
            (k): k is FacilityKind => typeof k === 'string' && (FACILITY_ORDER as string[]).includes(k),
          ),
        );
      }
      this.restoredDaily = true;
    }
    // validate home/work references
    const houses = s.plots.filter((q) => q.kind === 'house');
    for (const p of s.people) {
      if (s.plots[p.homePlot]?.kind !== 'house') {
        p.homePlot = houses[0]?.index ?? -1;
      }
      const wp = p.workPlot >= 0 ? s.plots[p.workPlot] : null;
      if (p.workPlot >= 0 && (!wp?.kind || !FACILITIES[wp.kind].staffJob)) {
        p.workPlot = -1;
        p.job = pick(FREE_JOBS);
      }
    }
    return s;
  }

  private migrateV1(data: Record<string, unknown>): GameState {
    const s = freshState();
    const saved = (data.residents as Record<string, unknown>[]).slice(0, POP_CAP);
    const used = new Set<string>();
    s.people = saved.map((sr, i) => {
      const p = makePerson(i + 1, false, used, 96 + (i % 8) * 16, 132 + Math.floor(i / 8) * 12);
      used.add(p.name);
      const num = (v: unknown, lo: number, hi: number, d: number) =>
        typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d;
      if (typeof sr.name === 'string') p.name = sr.name.slice(0, 10);
      p.energy = num(sr.energy, 0, 100, 50);
      p.hair = Math.floor(num(sr.hair, 0, 7, 0));
      p.skin = Math.floor(num(sr.skin, 0, 4, 0));
      p.clothes = Math.floor(num(sr.clothes, 0, 15, 0));
      p.pants = Math.floor(num(sr.pants, 0, 5, 0));
      p.style = Math.floor(num(sr.style, 0, 7, 0));
      p.satisfaction = 62;
      return p;
    });
    s.nextId = s.people.length + 1;
    // grandfather the v1 library if it was built
    if (data.libraryBuilt === true) {
      s.plots[1].kind = 'library';
    }
    // ensure housing for everyone: add/upgrade houses on empty plots
    const housing = () => s.plots
      .filter((p) => p.kind === 'house')
      .reduce((sum, p) => sum + FACILITIES.house.capacity[p.level - 1], 0);
    const emptyOrder = [9, 10, 6, 7, 2, 1];
    for (const idx of emptyOrder) {
      if (housing() >= s.people.length) break;
      if (!s.plots[idx].kind) s.plots[idx].kind = 'house';
    }
    for (const plot of s.plots) {
      if (housing() >= s.people.length) break;
      if (plot.kind === 'house' && plot.level < 3) plot.level++;
    }
    // assign homes
    const houses = s.plots.filter((p) => p.kind === 'house');
    let hi = 0;
    let inHouse = 0;
    for (const p of s.people) {
      while (hi < houses.length - 1 && inHouse >= FACILITIES.house.capacity[houses[hi].level - 1]) {
        hi++;
        inHouse = 0;
      }
      p.homePlot = houses[hi]?.index ?? 8;
      inHouse++;
    }
    s.money = 1100; // starting funds + migration bonus
    s.monthStartMoney = s.money;
    s.monthStartPop = s.people.length;
    s.migrated = true;
    s.news = ['町がリニューアル！施設を建てて、来訪者のお金で育てよう'];
    return s;
  }
}
