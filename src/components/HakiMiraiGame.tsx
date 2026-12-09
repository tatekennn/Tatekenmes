'use client';

import { useEffect, useRef, useState } from 'react';
import styles from '@/app/game/game.module.css';

const ROUND_MS = 6000;
const CUE_MS = 450;
const CUE_ON_MS = 350;
const ROUND_LENGTHS = [2, 2, 3, 3, 4, 4, 5, 5];
const GAME_MS = ROUND_LENGTHS.length * ROUND_MS;
const TILES = [
  { icon: '●', label: '丸' },
  { icon: '▲', label: '三角' },
  { icon: '◆', label: 'ひし形' },
  { icon: '✦', label: '星' },
];

type Run = { start: number; patterns: number[][] };
type Answer = { round: number; count: number; outcome?: 'correct' | 'wrong' };

function makePattern(length: number) {
  const pattern: number[] = [];
  for (let index = 0; index < length; index++) {
    // Consecutive cues always move so the next step is easy to distinguish.
    const choices = TILES.map((_, tile) => tile).filter((tile) => tile !== pattern[index - 1]);
    pattern.push(choices[Math.floor(Math.random() * choices.length)]);
  }
  return pattern;
}

export default function HakiMiraiGame() {
  const [run, setRun] = useState<Run | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [score, setScore] = useState(0);
  const lastAnswer = useRef<Answer | null>(null);

  useEffect(() => {
    if (!run) return;

    const tick = () => {
      const time = Math.min(GAME_MS, performance.now() - run.start);
      setElapsed(time);
      if (time >= GAME_MS) window.clearInterval(timer);
    };
    const timer = window.setInterval(tick, 50);
    return () => window.clearInterval(timer);
  }, [run]);

  function start() {
    const patterns = ROUND_LENGTHS.map(makePattern);
    lastAnswer.current = null;
    setAnswer(null);
    setScore(0);
    setElapsed(0);
    setRun({ start: performance.now(), patterns });
  }

  const round = Math.min(ROUND_LENGTHS.length - 1, Math.floor(elapsed / ROUND_MS));
  const pattern = run?.patterns[round] ?? [];
  const roundElapsed = elapsed % ROUND_MS;
  const showing = roundElapsed < pattern.length * CUE_MS;
  const activeTile = showing && roundElapsed % CUE_MS < CUE_ON_MS
    ? pattern[Math.floor(roundElapsed / CUE_MS)]
    : undefined;
  const current = answer?.round === round ? answer : null;
  const finished = elapsed >= GAME_MS;
  const canAnswer = Boolean(run && !finished && !showing && !current?.outcome);

  function choose(tile: number) {
    if (!run || !canAnswer) return;

    // Use the actual clock to reject input that arrived after the displayed round.
    if (Math.floor((performance.now() - run.start) / ROUND_MS) !== round) return;
    const previous = lastAnswer.current?.round === round ? lastAnswer.current : null;
    if (previous?.outcome) return;

    const count = previous?.count ?? 0;
    const correct = pattern[count] === tile;
    const next: Answer = { round, count: correct ? count + 1 : count };
    if (!correct) next.outcome = 'wrong';
    if (next.count === pattern.length) {
      next.outcome = 'correct';
      setScore((value) => value + 1);
    }
    lastAnswer.current = next;
    setAnswer(next);
  }

  const status = showing
    ? '見て覚えろ！'
    : current?.outcome === 'correct'
      ? 'お見通し！ 次の足あとを待て。'
      : current?.outcome === 'wrong'
        ? 'そっちは壁だ。次の足あとを待て。'
        : `光った順に押せ！ ${current?.count ?? 0} / ${pattern.length}`;

  return (
    <>
      <p className={styles.rule}>光ったマスを、光った順に押せ。見聞色で未来をカンニングだ。</p>
      {(!run || finished) ? (
        <section className={styles.intro} aria-label={finished ? '結果' : '修行の案内'}>
          <p>{finished ? `的中 ${score} / ${ROUND_LENGTHS.length} 問` : '48秒・全8問'}</p>
          {finished && <p>{score === ROUND_LENGTHS.length ? '未来が丸見え。明日の献立まで分かる。' : '見聞色、まだ圏外の場所がある。'}</p>}
          <button className={styles.action} type="button" onClick={start}>
            {finished ? 'もう一度修行する' : '修行を始める'}
          </button>
        </section>
      ) : (
        <section aria-label="修行中">
          <div className={styles.hud}>
            <span>第 {round + 1} / {ROUND_LENGTHS.length} 問</span>
            <span>残り {Math.ceil((GAME_MS - elapsed) / 1000)} 秒</span>
          </div>
          <p className={styles.status} role="status">{status}</p>
          <div className={styles.board}>
            {TILES.map(({ icon, label }, tile) => (
              <button
                key={label}
                type="button"
                className={styles.tile}
                data-lit={activeTile === tile}
                aria-label={label}
                aria-disabled={!canAnswer}
                onClick={() => choose(tile)}
              >
                <span aria-hidden="true">{icon}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
