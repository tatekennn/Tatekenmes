'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './town.module.css';
import { Engine } from './game/engine';
import { Renderer, DrawOpts } from './game/render';
import { TownAudio } from './game/audio';
import {
  FACILITIES, FACILITY_ORDER, PLAZA_INDEX, RANKS, Settlement,
  W, H, seasonOf, SEASON_LABEL, isEventDay, SEASON_EVENT, yen, SYNERGY,
} from './game/catalog';

type Mode = 'normal' | 'build' | 'upgrade';
type Sheet =
  | { type: 'none' }
  | { type: 'build'; plot: number }
  | { type: 'facility'; plot: number }
  | { type: 'person'; id: number }
  | { type: 'info' }
  | { type: 'settings' }
  | { type: 'settlement'; data: Settlement };

interface Hud {
  money: number;
  pop: number;
  housing: number;
  date: string;
  rank: number;
  rankTitle: string;
  goal: string;
  reputation: number;
  haki: number;
  hakiNeed: number;
  news: string[];
}

const SETTINGS_KEY = 'haki-town-settings';
const SETTLEMENT_KEY = 'haki-town-settlement';

export default function Town() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const audioRef = useRef<TownAudio | null>(null);
  const speedRef = useRef(1);
  const pausedRef = useRef(false);
  const modeRef = useRef<Mode>('normal');
  const sheetRef = useRef<Sheet>({ type: 'none' });
  const upgradeableRef = useRef<Set<number>>(new Set());
  const toastTimer = useRef(0);
  const bannerTimer = useRef(0);

  const [hud, setHud] = useState<Hud | null>(null);
  const [mode, setModeState] = useState<Mode>('normal');
  const [sheet, setSheetState] = useState<Sheet>({ type: 'none' });
  const [toast, setToast] = useState('');
  const [banner, setBanner] = useState<{ title: string; sub: string } | null>(null);
  const [speed, setSpeedState] = useState(1);
  const [muted, setMuted] = useState(false);
  const [bgmOn, setBgmOn] = useState(true);
  const [tickerIdx, setTickerIdx] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  const [, setTick] = useState(0);

  const setMode = useCallback((m: Mode) => {
    modeRef.current = m;
    setModeState(m);
  }, []);
  const setSheet = useCallback((s: Sheet) => {
    if (sheetRef.current.type === 'settlement' && s.type !== 'settlement') {
      try { localStorage.removeItem(SETTLEMENT_KEY); } catch { /* ignore */ }
    }
    sheetRef.current = s;
    pausedRef.current = s.type === 'settlement';
    setSheetState(s);
    setConfirmReset(false);
  }, []);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 3600);
  }, []);
  const showBanner = useCallback((title: string, sub: string) => {
    setBanner({ title, sub });
    window.clearTimeout(bannerTimer.current);
    bannerTimer.current = window.setTimeout(() => setBanner(null), 4200);
  }, []);

  const persistSettings = useCallback((m: boolean, b: boolean) => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ muted: m, bgmOn: b }));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d')!;

    let initMuted = false;
    let initBgm = true;
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { muted?: boolean; bgmOn?: boolean };
        initMuted = parsed.muted === true;
        initBgm = parsed.bgmOn !== false;
      }
    } catch { /* ignore */ }
    setMuted(initMuted);
    setBgmOn(initBgm);

    const audio = new TownAudio();
    audio.muted = initMuted;
    audio.bgmOn = initBgm;
    audioRef.current = audio;

    const engine = new Engine({
      onToast: showToast,
      onBanner: showBanner,
      onSettlement: (data) => {
        try { localStorage.setItem(SETTLEMENT_KEY, JSON.stringify(data)); } catch { /* ignore */ }
        setSheet({ type: 'settlement', data });
      },
      onSe: (name) => {
        if (name === 'coin') audio.coin();
        else if (name === 'heart') audio.heart();
        else if (name === 'build') audio.build();
        else if (name === 'levelUp') audio.levelUp();
        else if (name === 'fanfare') audio.fanfare();
        else audio.error();
      },
    });
    engineRef.current = engine;
    if (engine.state.migrated) {
      showToast('町がリニューアル！住民はそのまま、施設と経済が増えたよ');
      engine.state.migrated = false;
      engine.save();
    }
    try {
      const pending = localStorage.getItem(SETTLEMENT_KEY);
      if (pending) {
        const data = JSON.parse(pending) as Settlement;
        if (data && typeof data.income === 'number') setSheet({ type: 'settlement', data });
      }
    } catch { /* ignore */ }
    const renderer = new Renderer();

    let scale = 2;
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const availW = Math.min(wrap.clientWidth, 960);
      const availH = Math.min(window.innerHeight * 0.66, 660);
      scale = Math.max(1, Math.floor(Math.min((availW * dpr) / W, (availH * dpr) / H)));
      canvas.width = W * scale;
      canvas.height = H * scale;
      canvas.style.width = `${(W * scale) / dpr}px`;
      canvas.style.height = `${(H * scale) / dpr}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    let lastHudJson = '';
    const syncHud = () => {
      const s = engine.state;
      const season = seasonOf(s.month);
      const event = isEventDay(s.month, s.day) ? `・${SEASON_EVENT[season]}開催中` : '';
      const next: Hud = {
        money: Math.round(s.money),
        pop: engine.population(),
        housing: engine.housingCap(),
        date: `${s.year}年目 ${s.month}月 ${s.day}日（${SEASON_LABEL[season]}）${event}`,
        rank: s.rank,
        rankTitle: RANKS[s.rank - 1].title,
        goal: engine.nextGoalText(),
        reputation: s.reputation,
        haki: s.hakiPoints,
        hakiNeed: engine.hakiNeed(),
        news: [...s.news],
      };
      const json = JSON.stringify(next);
      if (json !== lastHudJson) {
        lastHudJson = json;
        setHud(next);
      }
      upgradeableRef.current = engine.upgradeablePlots();
    };
    syncHud();

    let raf = 0;
    let last = performance.now();
    let hudT = 0;
    let saveT = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dtReal = Math.min(0.05, (now - last) / 1000);
      last = now;
      const speedNow = pausedRef.current ? 0 : speedRef.current;
      if (speedNow > 0 && !document.hidden) {
        engine.update(dtReal * speedNow);
      }
      const sheetNow = sheetRef.current;
      const opts: DrawOpts = {
        mode: modeRef.current,
        selectedPlot: sheetNow.type === 'build' || sheetNow.type === 'facility' ? sheetNow.plot : -1,
        selectedPerson: sheetNow.type === 'person' ? sheetNow.id : -1,
        upgradeable: upgradeableRef.current,
      };
      renderer.draw(engine.state, ctx, scale, opts);
      hudT += dtReal;
      if (hudT > 0.25) {
        hudT = 0;
        syncHud();
        if (sheetRef.current.type !== 'none') setTick((v) => v + 1);
      }
      saveT += dtReal;
      if (saveT > 5) {
        saveT = 0;
        if (engine.state.dirty) engine.save();
      }
    };
    raf = requestAnimationFrame(loop);

    const tickerTimer = window.setInterval(() => setTickerIdx((v) => v + 1), 6000);
    const onVis = () => {
      if (document.hidden) engine.save();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.clearInterval(tickerTimer);
      document.removeEventListener('visibilitychange', onVis);
      engine.save();
      audio.dispose();
      window.clearTimeout(toastTimer.current);
      window.clearTimeout(bannerTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const unlockAudio = () => audioRef.current?.unlock();

  const tapStartRef = useRef<{ x: number; y: number } | null>(null);
  const onCanvasTap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const start = tapStartRef.current;
    tapStartRef.current = null;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 12) return; // was a scroll
    unlockAudio();
    const engine = engineRef.current;
    const canvas = canvasRef.current;
    if (!engine || !canvas) return;
    if (sheetRef.current.type === 'settlement') return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const y = ((e.clientY - rect.top) / rect.height) * H;
    audioRef.current?.button();
    if (mode === 'build' || mode === 'upgrade') {
      const plotIndex = engine.pickPlot(x, y);
      const plot = plotIndex >= 0 ? engine.state.plots[plotIndex] : null;
      if (mode === 'build') {
        if (plot && plotIndex !== PLAZA_INDEX && !plot.kind) setSheet({ type: 'build', plot: plotIndex });
        else showToast('光っている空き地をタップしてね');
      } else {
        if (plot?.kind) setSheet({ type: 'facility', plot: plotIndex });
        else showToast('改築したい施設をタップしてね');
      }
      return;
    }
    const hit = engine.pick(x, y);
    if (hit.type === 'person') {
      engine.cheer(hit.id);
      setSheet({ type: 'person', id: hit.id });
    } else if (hit.type === 'plot') {
      if (hit.id === PLAZA_INDEX) {
        showToast('噴水広場。町の中心だよ');
        setSheet({ type: 'none' });
      } else if (!engine.state.plots[hit.id].kind) {
        setSheet({ type: 'build', plot: hit.id });
      } else {
        setSheet({ type: 'facility', plot: hit.id });
      }
    } else {
      setSheet({ type: 'none' });
    }
  };

  const setSpeed = (v: number) => {
    speedRef.current = v;
    setSpeedState(v);
    unlockAudio();
    audioRef.current?.button();
  };
  const toggleMute = () => {
    unlockAudio();
    const next = !muted;
    setMuted(next);
    audioRef.current?.setMuted(next);
    persistSettings(next, bgmOn);
  };
  const toggleBgm = () => {
    unlockAudio();
    const next = !bgmOn;
    setBgmOn(next);
    audioRef.current?.setBgmOn(next);
    persistSettings(muted, next);
  };

  const engine = engineRef.current;
  const ticker = hud?.news.length ? hud.news[tickerIdx % hud.news.length] : '';

  return (
    <div className={styles.game} onPointerDown={unlockAudio}>
      <div className={styles.hud}>
        <div className={styles.stat}>
          <span className={styles.statLabel}>資金</span>
          <strong>{hud ? yen(hud.money) : '—'}</strong>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>人口</span>
          <strong>{hud ? `${hud.pop} / ${hud.housing}人` : '—'}</strong>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>評判</span>
          <strong>{hud ? hud.reputation : '—'}</strong>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>覇気ポイント</span>
          <strong>{hud ? `${hud.haki} / ${hud.hakiNeed}` : '—'}</strong>
        </div>
        <div className={styles.hudRight}>
          <div className={styles.dateLine}>{hud?.date ?? ''}</div>
          <div className={styles.rankLine}>
            ランク{hud?.rank}「{hud?.rankTitle}」
          </div>
          <div className={styles.goalLine}>{hud?.goal ?? ''}</div>
        </div>
        <div className={styles.speedBtns}>
          {([[0, '停止'], [1, '通常'], [2, '早送り']] as const).map(([v, label]) => (
            <button
              key={v}
              type="button"
              className={speed === v ? styles.speedActive : styles.speedBtn}
              aria-pressed={speed === v}
              onClick={() => setSpeed(v)}
            >
              {label}
            </button>
          ))}
          <button type="button" className={styles.speedBtn} onClick={toggleMute}>
            {muted ? '音OFF' : '音ON'}
          </button>
        </div>
      </div>

      <div className={styles.stageWrap} ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          onPointerDown={(e) => { tapStartRef.current = { x: e.clientX, y: e.clientY }; }}
          onPointerUp={onCanvasTap}
          onPointerCancel={() => { tapStartRef.current = null; }}
        />
        {toast && <div className={styles.toast}>{toast}</div>}
        {banner && (
          <div className={styles.banner}>
            <div className={styles.bannerTitle}>{banner.title}</div>
            <div className={styles.bannerSub}>{banner.sub}</div>
          </div>
        )}
        {mode !== 'normal' && (
          <div className={styles.modeHint}>
            {mode === 'build' ? '空き地をタップして建てる施設を選ぼう' : '改築したい施設をタップしよう'}
          </div>
        )}
        {sheet.type === 'settlement' && <div className={styles.backdrop} />}
        {engine && sheet.type !== 'none' && (
          <SheetView
            engine={engine}
            sheet={sheet}
            close={() => setSheet({ type: 'none' })}
            onBuilt={() => {
              setSheet({ type: 'none' });
              setMode('normal');
            }}
            showToast={showToast}
            bgmOn={bgmOn}
            muted={muted}
            toggleBgm={toggleBgm}
            toggleMute={toggleMute}
            confirmReset={confirmReset}
            setConfirmReset={setConfirmReset}
            onReset={() => {
              engine.reset();
              setSheet({ type: 'none' });
              setMode('normal');
              showToast('町を最初から作り直したよ');
            }}
          />
        )}
      </div>

      <div className={styles.ticker}>
        <span className={styles.tickerLabel}>町のニュース</span>
        <span key={ticker} className={styles.tickerText}>{ticker}</span>
      </div>

      <div className={styles.commandBar}>
        <button
          type="button"
          className={mode === 'build' ? styles.cmdActive : styles.cmd}
          aria-pressed={mode === 'build'}
          onClick={() => { if (sheet.type === 'settlement') return; unlockAudio(); audioRef.current?.button(); setMode(mode === 'build' ? 'normal' : 'build'); }}
        >
          建てる
        </button>
        <button
          type="button"
          className={mode === 'upgrade' ? styles.cmdActive : styles.cmd}
          aria-pressed={mode === 'upgrade'}
          onClick={() => { if (sheet.type === 'settlement') return; unlockAudio(); audioRef.current?.button(); setMode(mode === 'upgrade' ? 'normal' : 'upgrade'); }}
        >
          改築
        </button>
        <button
          type="button"
          className={styles.cmd}
          onClick={() => {
            unlockAudio();
            if (!engineRef.current?.cheerLowest()) showToast('今は応援できる住民がいないみたい');
          }}
        >
          応援する
        </button>
        <button
          type="button"
          className={styles.cmd}
          onClick={() => { if (sheet.type === 'settlement') return; unlockAudio(); audioRef.current?.button(); setSheet({ type: 'info' }); }}
        >
          情報
        </button>
        <button
          type="button"
          className={styles.cmd}
          onClick={() => { if (sheet.type === 'settlement') return; unlockAudio(); audioRef.current?.button(); setSheet({ type: 'settings' }); }}
        >
          設定
        </button>
      </div>
      <p className={styles.help}>
        住民をタップすると覇気を送れる。空き地をタップして施設を建てると、バス停から来訪者が来てお金を使ってくれる。
        1か月は6日、季節は2か月ごと。月末には決算があるよ。進捗は自動保存される。
      </p>
    </div>
  );
}

function SheetView(props: {
  engine: Engine;
  sheet: Sheet;
  close: () => void;
  onBuilt: () => void;
  showToast: (m: string) => void;
  bgmOn: boolean;
  muted: boolean;
  toggleBgm: () => void;
  toggleMute: () => void;
  confirmReset: boolean;
  setConfirmReset: (v: boolean) => void;
  onReset: () => void;
}) {
  const { engine, sheet, close } = props;
  const s = engine.state;

  let title = '';
  let body: React.ReactNode = null;

  if (sheet.type === 'build') {
    title = '空き地に建てる';
    body = (
      <div className={styles.buildList}>
        {FACILITY_ORDER.map((kind) => {
          const def = FACILITIES[kind];
          const locked = s.rank < def.unlockRank;
          const afford = s.money >= def.cost[0];
          return (
            <button
              key={kind}
              type="button"
              disabled={locked || !afford}
              className={styles.buildItem}
              onClick={() => {
                const res = engine.build(sheet.plot, kind);
                if (res.ok) props.onBuilt();
                else props.showToast(res.reason);
              }}
            >
              <span className={styles.buildHead}>
                <strong>{def.name}</strong>
                <span className={styles.buildCost}>{locked ? `ランク${def.unlockRank}で解放` : yen(def.cost[0])}</span>
              </span>
              <span className={styles.buildDesc}>{def.desc}</span>
              <span className={styles.buildStats}>
                {def.price[0] > 0 ? `料金${yen(def.price[0])}・` : '無料・'}
                定員{def.capacity[0]}・魅力{def.appeal[0]}・維持費{yen(def.upkeep[0])}/日
                {!afford && !locked ? '（資金不足）' : ''}
              </span>
            </button>
          );
        })}
      </div>
    );
  } else if (sheet.type === 'facility') {
    const plot = s.plots[sheet.plot];
    if (plot.kind) {
      const def = FACILITIES[plot.kind];
      const lv = plot.level;
      title = `${def.name} Lv${lv}`;
      const synergyKinds = SYNERGY[plot.kind] ?? [];
      const synergyText = synergyKinds.length
        ? synergyKinds.map((k) => FACILITIES[k].name).join('・') + 'が近いと魅力アップ'
        : '';
      const upgradeCost = lv < 3 ? def.cost[lv] : null;
      const lv3Locked = lv === 2 && s.rank < 3;
      body = (
        <div>
          <p className={styles.sheetDesc}>{def.desc}{synergyText ? `（${synergyText}）` : ''}</p>
          <dl className={styles.statGrid}>
            <div><dt>料金</dt><dd>{def.price[lv - 1] > 0 ? yen(def.price[lv - 1]) : '無料'}</dd></div>
            <div><dt>定員</dt><dd>{def.capacity[lv - 1]}</dd></div>
            <div><dt>魅力</dt><dd>{engine.appealOf(plot)}{engine.appealOf(plot) > def.appeal[lv - 1] ? `（相性+${engine.appealOf(plot) - def.appeal[lv - 1]}）` : ''}</dd></div>
            <div><dt>維持費</dt><dd>{yen(def.upkeep[lv - 1])}/日</dd></div>
            <div><dt>利用中 / 待ち</dt><dd>{plot.inside.length}人 / {plot.queue.length}人</dd></div>
            <div><dt>累計来訪</dt><dd>{plot.totalVisitors}人</dd></div>
            <div><dt>累計売上</dt><dd>{yen(plot.totalSales)}</dd></div>
          </dl>
          <DemolishButton engine={engine} plot={sheet.plot} name={def.name} refund={Math.floor(def.cost[0] * 0.3)} close={close} showToast={props.showToast} />
          {upgradeCost !== null ? (
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={lv3Locked || s.money < upgradeCost}
              onClick={() => {
                const res = engine.upgrade(sheet.plot);
                if (!res.ok) props.showToast(res.reason);
              }}
            >
              {lv3Locked
                ? 'Lv3改築はランク3で解放'
                : `Lv${lv + 1}に改築する（${yen(upgradeCost)}）${s.money < upgradeCost ? '・資金不足' : ''}`}
            </button>
          ) : (
            <p className={styles.sheetDesc}>最大レベルだよ。</p>
          )}
        </div>
      );
    }
  } else if (sheet.type === 'person') {
    const p = s.people.find((q) => q.id === sheet.id);
    if (p) {
      title = p.visitor ? `${p.name}（来訪者）` : `${p.name} Lv${p.level}`;
      const homeName = p.homePlot >= 0 && s.plots[p.homePlot]?.kind
        ? FACILITIES[s.plots[p.homePlot].kind!].name : '—';
      const workName = p.workPlot >= 0 && s.plots[p.workPlot]?.kind
        ? FACILITIES[s.plots[p.workPlot].kind!].name : '—';
      body = (
        <div>
          <dl className={styles.statGrid}>
            <div><dt>職業</dt><dd>{p.job}</dd></div>
            {!p.visitor && <div><dt>住まい</dt><dd>{homeName}</dd></div>}
            {!p.visitor && <div><dt>職場</dt><dd>{workName}</dd></div>}
            <div><dt>今日の利用</dt><dd>{p.visitsToday}か所</dd></div>
          </dl>
          <div className={styles.barRow}>
            <span>満足度</span>
            <div className={styles.bar}><div className={styles.barFillPink} style={{ width: `${p.satisfaction}%` }} /></div>
            <span>{Math.round(p.satisfaction)}</span>
          </div>
          {!p.visitor && (
            <div className={styles.barRow}>
              <span>覇気</span>
              <div className={styles.bar}><div className={styles.barFillGold} style={{ width: `${p.energy}%` }} /></div>
              <span>{Math.round(p.energy)}</span>
            </div>
          )}
          {!p.visitor && (
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => {
                if (!engine.cheer(p.id)) props.showToast('今は応援できないみたい');
              }}
            >
              覇気を送る
            </button>
          )}
        </div>
      );
    } else {
      title = 'もう帰ってしまったみたい';
    }
  } else if (sheet.type === 'info') {
    title = '町の情報';
    const next = s.rank < 4 ? RANKS[s.rank] : null;
    body = (
      <div>
        <dl className={styles.statGrid}>
          <div><dt>資金</dt><dd>{yen(s.money)}</dd></div>
          <div><dt>人口 / 住居枠</dt><dd>{engine.population()} / {engine.housingCap()}人</dd></div>
          <div><dt>評判</dt><dd>{s.reputation}</dd></div>
          <div><dt>維持費</dt><dd>{yen(engine.upkeepPerDay())}/日</dd></div>
          <div><dt>累計来訪者</dt><dd>{s.totalVisitors}人</dd></div>
          <div><dt>累計売上</dt><dd>{yen(s.totalSales)}</dd></div>
        </dl>
        {next && (
          <>
            <h3 className={styles.sheetH3}>ランク{next.rank}「{next.title}」の条件</h3>
            <ul className={styles.condList}>
              {engine.rankConditions(next.rank).map((c) => (
                <li key={c.label} className={c.ok ? styles.condOk : ''}>
                  {c.ok ? '達成' : '未達'}：{c.label}
                </li>
              ))}
            </ul>
            <p className={styles.sheetDesc}>解放：{next.unlockText}</p>
          </>
        )}
        <h3 className={styles.sheetH3}>住民（{engine.population()}人）</h3>
        <p className={styles.sheetDesc}>
          {engine.residents().map((p) => `${p.name}（${p.job}・Lv${p.level}）`).join('、')}
        </p>
        <h3 className={styles.sheetH3}>最近のニュース</h3>
        <ul className={styles.newsList}>
          {s.news.slice(0, 8).map((n, i) => <li key={i}>{n}</li>)}
        </ul>
        <h3 className={styles.sheetH3}>遊び方</h3>
        <p className={styles.sheetDesc}>
          空き地に施設を建てると、バス停から来訪者が来てお金を使ってくれる。住民をタップして覇気を送ると
          覇気ポイントが貯まり、住居枠と満足度が足りていれば新しい住民が引っ越してくる。
          家を増やして人口を増やし、評判を上げて町のランクを上げよう。季節イベントの日は来訪者が増えるよ。
        </p>
      </div>
    );
  } else if (sheet.type === 'settings') {
    title = '設定';
    body = (
      <div>
        <div className={styles.settingRow}>
          <span>BGM</span>
          <button type="button" className={styles.toggleBtn} onClick={props.toggleBgm}>
            {props.bgmOn ? 'ON' : 'OFF'}
          </button>
        </div>
        <div className={styles.settingRow}>
          <span>効果音・全体の音</span>
          <button type="button" className={styles.toggleBtn} onClick={props.toggleMute}>
            {props.muted ? 'OFF' : 'ON'}
          </button>
        </div>
        <p className={styles.sheetDesc}>音は画面をタップしてから鳴り始めるよ。</p>
        <div className={styles.settingRow}>
          <span>町を最初から作り直す</span>
          {props.confirmReset ? (
            <button type="button" className={styles.dangerBtn} onClick={props.onReset}>
              本当にリセットする
            </button>
          ) : (
            <button type="button" className={styles.toggleBtn} onClick={() => props.setConfirmReset(true)}>
              リセット
            </button>
          )}
        </div>
      </div>
    );
  } else if (sheet.type === 'settlement') {
    const d = sheet.data;
    title = `${d.year}年目 ${d.month}月の決算`;
    body = (
      <div>
        <dl className={styles.statGrid}>
          <div><dt>施設売上</dt><dd>{yen(d.sales)}</dd></div>
          <div><dt>勤務収入</dt><dd>{yen(d.work)}</dd></div>
          <div><dt>町から補助金</dt><dd>{yen(d.subsidy)}</dd></div>
          <div><dt>収入合計</dt><dd>{yen(d.income)}</dd></div>
          <div><dt>建設・改築</dt><dd>-{yen(d.build)}</dd></div>
          <div><dt>維持費</dt><dd>-{yen(d.upkeep)}</dd></div>
          <div><dt>支出合計</dt><dd>-{yen(d.expense)}</dd></div>
          <div><dt>今月の収支</dt><dd>{d.income - d.expense >= 0 ? '+' : '-'}{yen(Math.abs(d.income - d.expense))}</dd></div>
        </dl>
        <p className={styles.sheetDesc}>
          資金 {yen(d.moneyStart)} → {yen(d.moneyEnd)}／
          人口 {d.popStart}人 → {d.popEnd}人／
          評判 {d.repStart} → {d.repEnd}
        </p>
        <button type="button" className={styles.primaryBtn} onClick={close}>
          次の月へ進む
        </button>
      </div>
    );
  }

  return (
    <div className={styles.sheet} role="dialog" aria-label={title}>
      <div className={styles.sheetHead}>
        <strong>{title}</strong>
        <button type="button" className={styles.sheetClose} onClick={close} aria-label="閉じる">
          ×
        </button>
      </div>
      <div className={styles.sheetBody}>{body}</div>
    </div>
  );
}


function DemolishButton(props: {
  engine: Engine;
  plot: number;
  name: string;
  refund: number;
  close: () => void;
  showToast: (m: string) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  return (
    <button
      type="button"
      className={confirm ? styles.dangerBtn : styles.demolishBtn}
      onClick={() => {
        if (!confirm) {
          setConfirm(true);
          return;
        }
        const res = props.engine.demolish(props.plot);
        if (res.ok) props.close();
        else props.showToast(res.reason);
      }}
    >
      {confirm
        ? `本当に${props.name}を取り壊す（${yen(props.refund)}返金）`
        : `取り壊す（${yen(props.refund)}返金）`}
    </button>
  );
}
