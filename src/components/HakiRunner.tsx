'use client';

import { useEffect, useRef, useState } from 'react';
import styles from '../app/game/game.module.css';

const WIDTH = 640;
const HEIGHT = 300;
const GROUND = 235;
const RUNNER_X = 94;

type Phase = 'ready' | 'running' | 'over';

interface Obstacle {
  x: number;
  width: number;
  height: number;
  kind: 'rock' | 'barrel';
}

function newRun() {
  return {
    phase: 'ready' as Phase,
    distance: 0,
    lift: 0,
    velocity: 0,
    nextObstacle: 390,
    obstacles: [] as Obstacle[],
  };
}

function drawTrack(ctx: CanvasRenderingContext2D, run: ReturnType<typeof newRun>) {
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
  sky.addColorStop(0, '#211530');
  sky.addColorStop(1, '#a54f38');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#ffc17e';
  ctx.beginPath();
  ctx.arc(495, 83, 38, 0, Math.PI * 2);
  ctx.fill();

  const ridgeOffset = (run.distance * 0.18) % 180;
  ctx.fillStyle = '#533044';
  ctx.beginPath();
  ctx.moveTo(0, GROUND);
  for (let x = -ridgeOffset - 180; x < WIDTH + 180; x += 180) {
    ctx.lineTo(x, 196);
    ctx.lineTo(x + 72, 110);
    ctx.lineTo(x + 140, 182);
  }
  ctx.lineTo(WIDTH, GROUND);
  ctx.fill();

  ctx.fillStyle = '#281c22';
  ctx.fillRect(0, GROUND, WIDTH, HEIGHT - GROUND);
  ctx.fillStyle = '#dd9260';
  ctx.fillRect(0, GROUND, WIDTH, 3);
  ctx.fillStyle = '#67453e';
  for (let x = -(run.distance % 78); x < WIDTH; x += 78) {
    ctx.fillRect(x, GROUND + 18, 24, 3);
    ctx.fillRect(x + 36, GROUND + 42, 14, 2);
  }

  for (const { x, width, height, kind } of run.obstacles) {
    const y = GROUND - height;
    if (kind === 'rock') {
      ctx.fillStyle = '#785563';
      ctx.beginPath();
      ctx.moveTo(x, GROUND);
      ctx.lineTo(x + 7, y + 11);
      ctx.lineTo(x + width * 0.57, y);
      ctx.lineTo(x + width - 5, y + 9);
      ctx.lineTo(x + width, GROUND);
      ctx.fill();
      ctx.fillStyle = '#a78288';
      ctx.beginPath();
      ctx.moveTo(x + 7, y + 11);
      ctx.lineTo(x + width * 0.57, y);
      ctx.lineTo(x + width * 0.46, GROUND - 6);
      ctx.fill();
    } else {
      ctx.fillStyle = '#a45d32';
      ctx.beginPath();
      ctx.roundRect(x, y, width, height, 6);
      ctx.fill();
      ctx.fillStyle = '#653a30';
      ctx.fillRect(x + width / 2 - 1, y + 2, 2, height - 4);
      ctx.fillStyle = '#e1a665';
      ctx.fillRect(x, y + 8, width, 4);
      ctx.fillRect(x, GROUND - 12, width, 4);
    }
  }

  const stride = run.lift > 0 ? 7 : Math.sin(run.distance / 12) * 9;
  ctx.save();
  ctx.translate(RUNNER_X, GROUND - run.lift);
  ctx.strokeStyle = '#ffd065';
  ctx.shadowColor = '#ff9d4f';
  ctx.shadowBlur = 12;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-23, -5);
  ctx.lineTo(-32, -20);
  ctx.lineTo(-22, -18);
  ctx.lineTo(-29, -33);
  ctx.lineTo(-16, -30);
  ctx.moveTo(9, -49);
  ctx.lineTo(21, -38);
  ctx.lineTo(16, -30);
  ctx.lineTo(26, -22);
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = '#211522';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(2, -20);
  ctx.lineTo(-stride, -9);
  ctx.lineTo(-stride - 4, -4);
  ctx.moveTo(2, -20);
  ctx.lineTo(stride + 5, -10);
  ctx.lineTo(stride + 3, -3);
  ctx.stroke();

  ctx.fillStyle = '#65294c';
  ctx.beginPath();
  ctx.roundRect(-8, -39, 21, 23, 5);
  ctx.fill();
  ctx.fillStyle = '#ffdb9e';
  ctx.beginPath();
  ctx.arc(7, -43, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffbd63';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(13, -45);
  ctx.lineTo(-5, -45);
  ctx.lineTo(-14, -39);
  ctx.stroke();
  ctx.restore();
}

export default function HakiRunner() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runRef = useRef(newRun());
  const [phase, setPhase] = useState<Phase>('ready');
  const [meters, setMeters] = useState(0);

  function act() {
    const run = runRef.current;
    if (run.phase !== 'running') {
      runRef.current = { ...newRun(), phase: 'running' };
      setMeters(0);
      setPhase('running');
    } else if (run.lift === 0) {
      run.velocity = 490;
      run.lift = 0.01;
    }
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.code !== 'Space' ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (event.target instanceof Element && event.target.closest(
          'a, button, input, textarea, select, [contenteditable]',
        ))
      ) return;

      event.preventDefault();
      if (!event.repeat) act();
    }

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    function paint() {
      ctx!.setTransform(canvas!.width / WIDTH, 0, 0, canvas!.height / HEIGHT, 0, 0);
      drawTrack(ctx!, runRef.current);
    }

    const observer = new ResizeObserver(() => {
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      paint();
    });
    observer.observe(canvas);

    let frame = 0;
    let previous = 0;
    let shownMeters = 0;
    function tick(now: number) {
      const dt = previous ? Math.min((now - previous) / 1000, 1 / 30) : 0;
      previous = now;
      const run = runRef.current;
      if (run.phase === 'running') {
        const speed = Math.min(570, 245 + run.distance * 0.035);
        const step = speed * dt;
        run.distance += step;
        if (run.lift > 0) {
          run.lift = Math.max(0, run.lift + run.velocity * dt);
          run.velocity -= 1500 * dt;
        }

        for (const obstacle of run.obstacles) obstacle.x -= step;
        if (run.distance >= run.nextObstacle) {
          const rock = Math.random() < 0.5;
          run.obstacles.push(rock
            ? { x: WIDTH, width: 43, height: 35, kind: 'rock' }
            : { x: WIDTH, width: 32, height: 47, kind: 'barrel' });
          run.nextObstacle += speed * (0.98 + Math.random() * 0.55);
        }
        run.obstacles = run.obstacles.filter(({ x, width }) => x + width > 0);

        const score = Math.floor(run.distance / 10);
        if (score !== shownMeters) {
          shownMeters = score;
          setMeters(score);
        }
        if (run.obstacles.some(({ x, width, height }) =>
          x + 4 < RUNNER_X + 13 && x + width - 4 > RUNNER_X - 7 && run.lift < height - 3
        )) {
          run.phase = 'over';
          setPhase('over');
        }
        paint();
      }
      frame = requestAnimationFrame(tick);
    }

    paint();
    window.addEventListener('keydown', onKeyDown);
    frame = requestAnimationFrame(tick);
    return () => {
      observer.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <>
      <div className={styles.distance}>
        <span>走行距離</span>
        <span>{meters} m</span>
      </div>
      <canvas
        ref={canvasRef}
        width={WIDTH}
        height={HEIGHT}
        className={styles.track}
        onClick={act}
        aria-label="覇気ダッシュの走路"
      />
      <div className={styles.controls}>
        <span role="status">
          {phase === 'over'
            ? `ゲームオーバー。覇気が尽きた……記録は ${meters} m！`
            : '画面をタップ・クリック、またはスペースキーでジャンプ。'}
        </span>
        <button className={styles.action} type="button" onClick={act}>
          {phase === 'ready' ? '走り出す' : phase === 'over' ? 'もう一度走る' : 'ジャンプ'}
        </button>
      </div>
    </>
  );
}
