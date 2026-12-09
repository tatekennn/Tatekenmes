'use client';

import { useEffect, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { formatScore, judge } from './score';
import styles from './battle.module.css';

const words = ['ドッカーン', '深夜の冷蔵庫', '極太うどん', '爆音目覚まし', '無言の圧力鍋', '巨大プリン'];
const phases = {
  versus: { label: '対峙！', next: 'charge', duration: 550 },
  charge: { label: '覇気、上昇中', next: 'clash', duration: 1000 },
  clash: { label: '激突！', next: 'result', duration: 430 },
  result: { label: '判定', next: null, duration: 0 },
} as const;

function randomWord(excluded: string) {
  const choices = words.filter((word) => word !== excluded);
  return choices[Math.floor(Math.random() * choices.length)];
}

export default function Battle() {
  const [left, setLeft] = useState('');
  const [right, setRight] = useState('');
  const [round, setRound] = useState<ReturnType<typeof judge> | null>(null);
  const [phase, setPhase] = useState<keyof typeof phases>('result');
  const [copy, setCopy] = useState<{ round: typeof round; status: 'done' | 'failed' } | null>(null);
  const copyStatus = copy?.round === round ? copy?.status : undefined;
  const gaugeMax = Math.max(2500, ...(round?.fighters.map(({ value }) => value) ?? []));

  useEffect(() => {
    const { next, duration } = phases[phase];
    if (!next) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => setPhase(next), reducedMotion ? 120 : duration);
    return () => window.clearTimeout(timer);
  }, [phase]);

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase !== 'result') return;
    const first = left.trim() || randomWord(right.trim());
    const second = right.trim() || randomWord(first);
    setRound(judge(first, second));
    setPhase('versus');
  }

  async function copyResult() {
    if (!round) return;
    try {
      await navigator.clipboard.writeText(round.share);
      setCopy({ round, status: 'done' });
    } catch {
      setCopy({ round, status: 'failed' });
    }
  }

  return (
    <>
      <form className={styles.form} onSubmit={start} autoComplete="off">
        <div className={styles.inputs}>
          <label>
            先攻
            <input value={left} onChange={(event) => setLeft(event.target.value)}
              placeholder="例：極太うどん" maxLength={24} spellCheck={false} autoCorrect="off"
              aria-describedby="battle-help" />
          </label>
          <label>
            後攻
            <input value={right} onChange={(event) => setRight(event.target.value)}
              placeholder="例：巨大プリン" maxLength={24} spellCheck={false} autoCorrect="off"
              aria-describedby="battle-help" />
          </label>
        </div>
        <p id="battle-help" className={styles.help}>空欄にはランダムな単語が参戦。入力はこのブラウザ内で判定します。</p>
        <button className={styles.start} type="submit" disabled={phase !== 'result'}>対決</button>
      </form>

      <section className={styles.arena} data-phase={round ? phase : 'idle'} aria-label="対戦会場">
        <p className={styles.phase}>{round ? phases[phase].label : '対戦待ち'}</p>
        <div className={styles.match}>
          {[0, 1].map((index) => {
            const fighter = round?.fighters[index];
            return (
              <div key={index} className={styles.fighter}
                data-winner={phase === 'result' && round?.winnerIndex === index}>
                <h2>{fighter?.name ?? (index === 0 ? '先攻' : '後攻')}</h2>
                <div className={styles.track} aria-hidden="true">
                  <span style={{ '--level': `${(fighter?.value ?? 0) / gaugeMax * 100}%` } as CSSProperties} />
                </div>
                {fighter && phase === 'result' && <p>覇気 <strong>{formatScore(fighter.value)}</strong></p>}
              </div>
            );
          })}
          <span className={styles.vs}>VS</span>
        </div>
        <div aria-live="polite" aria-atomic="true">
          {round && phase === 'result' && (
            <div className={styles.result}>
              <h2>{round.title}</h2>
              <p>{round.comment}</p>
            </div>
          )}
        </div>
        {round && phase === 'result' && (
          <div className={styles.share}>
            <button type="button" onClick={copyResult}>結果をコピー</button>
            <div role="status">
              {copyStatus === 'done' && 'コピーしました。'}
              {copyStatus === 'failed' && '自動でコピーできませんでした。下のテキストを選択してコピーできます。'}
            </div>
            {copyStatus === 'failed' && (
              <textarea readOnly value={round.share} aria-label="コピー用の結果" onFocus={(event) => event.target.select()} />
            )}
          </div>
        )}
      </section>
    </>
  );
}
