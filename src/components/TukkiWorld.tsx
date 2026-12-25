'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { WORLD_RADIUS, PLAYGROUND, groundHeight } from '@/lib/tukki-game';
import { createLife, stepLife, lifeSnapshot, interact, RESIDENTS, BENCHES, HOMES, type Life } from '@/lib/tukki-life';
import { createClock, isSantaSeason, isSnowSeason, momentOf, nextMoment, MOMENTS, type DayClock, type Moment } from '@/lib/tukki-sky';
import { MEMORIES, loadMemories, newMemories, saveMemories } from '@/lib/tukki-memories';
import { ACORN_SPOTS } from '@/lib/tukki-play';
import { createSound, type TukkiSound } from '@/lib/tukki-sound';
import TukkiVillage from './TukkiVillage';
import * as THREE from 'three';
import TukkiLandscape from './TukkiLandscape';
import TukkiSky from './TukkiSky';
import TukkiAmbient from './TukkiAmbient';
import TukkiPlayground from './TukkiPlayground';
import TukkiModel, { TUKKI_COLORS, type TukkiHandle } from './TukkiModel';

/* ------------------------------------------------------------------ */
/*  定数                                                               */
/* ------------------------------------------------------------------ */

const SKY_BOTTOM = '#dff4db';
const HUD_LINES: Record<Moment, string> = { morning: 'おはよう。今日は、どこへ行こう？', day: '今日は、どこへ行こう？', evening: '夕やけがきれいだね。', night: '星がきれいな夜だね。' };
const SOUND_KEY = 'tukki-sound-v1';

/* ------------------------------------------------------------------ */
/*  入力（キーボード＋タッチ）を ref に集約し、描画ループから読む       */
/* ------------------------------------------------------------------ */
interface InputState {
  fwd: number; // -1..1（前後）
  side: number; // -1..1（左右）
  jump: boolean;
  yawDelta: number; // ドラッグによるカメラ回転の蓄積
  pitchDelta: number;
}

function useInput(enabled: boolean) {
  const input = useRef<InputState>({ fwd: 0, side: 0, jump: false, yawDelta: 0, pitchDelta: 0 });
  const keys = useRef<Set<string>>(new Set());
  const stick = useRef({ x: 0, y: 0 });
  const jumpButton = useRef(false);
  const recompute = useRef(() => {});

  useEffect(() => {
    recompute.current = () => {
      const k = keys.current;
      const kf = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      const ks = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      input.current.fwd = THREE.MathUtils.clamp(kf + -stick.current.y, -1, 1);
      input.current.side = THREE.MathUtils.clamp(ks + stick.current.x, -1, 1);
      input.current.jump = k.has('Space') || jumpButton.current;
    };
    const down = (e: KeyboardEvent) => {
      if (!enabled) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      keys.current.add(e.code);
      recompute.current();
    };
    const up = (e: KeyboardEvent) => {
      keys.current.delete(e.code);
      recompute.current();
    };
    const blur = () => {
      keys.current.clear();
      stick.current = { x: 0, y: 0 };
      jumpButton.current = false;
      recompute.current();
    };
    blur();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      blur();
    };
  }, [enabled]);

  const setStick = (x: number, y: number) => {
    stick.current = { x, y };
    recompute.current();
  };
  const setButton = (pressed: boolean) => {
    jumpButton.current = pressed;
    recompute.current();
  };

  return { input, setStick, setButton };
}

/* ------------------------------------------------------------------ */
/*  プレイヤー                                                         */
/* ------------------------------------------------------------------ */
type PhotoCamera = { distance: number; height: number; side: number };

function LifeScene({ input, game, clock, onUpdate, playerPos, running, intro, snow, santa, photoCamera }: {
  input: React.MutableRefObject<InputState>; game: Life; clock: DayClock; running: boolean; intro: boolean; snow: boolean; santa: boolean; photoCamera: PhotoCamera | null;
  onUpdate: (game: Life) => void; playerPos: React.MutableRefObject<THREE.Vector3>;
}) {
  const yaw = useRef(0), pitch = useRef(0.3);
  const photoYaw = useRef(0), photoPitch = useRef(0.18);
  useEffect(() => { if (photoCamera) { photoYaw.current = game.actors[0].facing; photoPitch.current = 0.18; } }, [!!photoCamera, game]);
  const camPos = useRef(new THREE.Vector3(0, 5, 12));
  const hudTime = useRef(0);
  const { camera, size } = useThree();
  const portrait = size.width / size.height < 0.85;
  const compactView = size.width <= 600 || size.height <= 500;
  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = portrait ? 68 : compactView ? 60 : 55;
      camera.updateProjectionMatrix();
    }
  }, [camera, portrait, compactView]);
  useFrame((state, dt) => {
    if (document.hidden) return;
    const inp = input.current;
    const activeYaw = photoCamera ? photoYaw : yaw, activePitch = photoCamera ? photoPitch : pitch;
    activeYaw.current -= inp.yawDelta;
    // 空を見上げられるよう、少しだけ下から見上げる角度まで許す
    activePitch.current = THREE.MathUtils.clamp(activePitch.current + inp.pitchDelta, photoCamera ? -0.1 : -0.04, 0.85);
    inp.yawDelta = inp.pitchDelta = 0;
    // はじめの画面では、草原をゆっくり見渡す
    if (intro) yaw.current = Math.sin(state.clock.getElapsedTime() * 0.13) * 0.32;
    game.moment = momentOf(clock.time); game.snow = snow;
    if (running) stepLife(game, dt, {
      x: -Math.sin(yaw.current) * inp.fwd + Math.cos(yaw.current) * inp.side,
      z: -Math.cos(yaw.current) * inp.fwd - Math.sin(yaw.current) * inp.side,
      jump: inp.jump,
    });
    const player = game.actors[0], floor = groundHeight(player.x, player.z);
    playerPos.current.set(player.x, player.y, player.z);
    const viewYaw = activeYaw.current, viewPitch = activePitch.current;
    const offset = new THREE.Vector3(Math.sin(viewYaw) * Math.cos(viewPitch), Math.sin(viewPitch), Math.cos(viewYaw) * Math.cos(viewPitch)).multiplyScalar(photoCamera?.distance ?? (portrait ? 18 : compactView ? 14 : 12));
    const framing = new THREE.Vector3(Math.cos(viewYaw) * (photoCamera?.side ?? 0), 0, -Math.sin(viewYaw) * (photoCamera?.side ?? 0));
    const target = new THREE.Vector3(player.x, floor + (photoCamera?.height ?? 1.2), player.z).add(offset).add(framing);
    target.y = Math.max(target.y, groundHeight(target.x, target.z) + 1.2);
    camPos.current.lerp(target, 1 - Math.exp(-6 * Math.min(dt, 0.1)));
    camera.position.copy(camPos.current);
    camera.lookAt(player.x + framing.x, floor + (photoCamera ? 1.8 : portrait ? 3 : 1.8) + (player.y - floor) * 0.35, player.z + framing.z);
    hudTime.current += dt;
    if (hudTime.current >= 0.1) { hudTime.current = 0; onUpdate(game); }
  }, -1);
  return <>
    {RESIDENTS.map((racer, index) => <ResidentModel key={racer.color} game={game} index={index} santa={santa && index === 0} />)}
  </>;
}

/** あいさつのときに頭の上へ出る、小さな吹き出し */
function bubbleTexture(glyph: string, color: string) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fffdf2'; ctx.strokeStyle = '#765329'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(64, 54, 46, 0.62 * Math.PI, 0.38 * Math.PI); ctx.lineTo(64, 122); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 56px sans-serif'; ctx.fillText(glyph, 64, 57);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}

function ResidentModel({ game, index, santa }: { game: Life; index: number; santa: boolean }) {
  const model = useRef<TukkiHandle>(null);
  const ring = useRef<THREE.Mesh>(null!);
  const bubble = useRef<THREE.Sprite>(null!);
  const wave = useRef(0), seat = useRef(0);
  const bubbleMap = useMemo(() => bubbleTexture(['♪', '♡', '✿'][index % 3], ['#e58a3a', '#e8668f', '#7c6fd6'][index % 3]), [index]);
  useEffect(() => () => bubbleMap.dispose(), [bubbleMap]);
  useFrame((_, dt) => {
    const actor = game.actors[index], m = model.current;
    if (!m) return;
    wave.current = THREE.MathUtils.damp(wave.current, game.elapsed < actor.waveUntil ? 1 : 0, 9, Math.min(dt, 0.1));
    const size = index === 0 ? 1 : 0.85, seated = index === 0 ? game.resting : game.elapsed < actor.sitUntil;
    seat.current = THREE.MathUtils.damp(seat.current, index > 0 && seated ? 1 : 0, 8, Math.min(dt, 0.1));
    bubble.current.visible = index > 0 && wave.current > 0.05;
    bubble.current.position.set(actor.x, actor.y + (4.5 + Math.sin(game.elapsed * 4) * 0.08) * size, actor.z);
    bubble.current.scale.setScalar(1.5 * Math.min(1, wave.current * 1.4));
    m.group.position.set(actor.x, actor.y + seat.current * 0.15, actor.z); m.group.rotation.y = actor.facing;
    const speed = Math.hypot(actor.vx, actor.vz);
    const forwardSpeed = actor.vx * Math.sin(actor.facing) + actor.vz * Math.cos(actor.facing);
    const sideSpeed = -actor.vx * Math.cos(actor.facing) + actor.vz * Math.sin(actor.facing);
    m.animate(actor.walk, Math.min(1, speed / (index === 0 ? 6.5 : 2.2)), forwardSpeed / 10 * 0.18, game.elapsed + index,
      speed > 0.2 ? sideSpeed / speed : 0, seated, wave.current);
    ring.current.position.set(actor.x, groundHeight(actor.x, actor.z) + 0.08, actor.z);
    ring.current.visible = index === 0 && game.resting;
  });
  return <>
    <TukkiModel ref={model} color={RESIDENTS[index].color} scale={index === 0 ? 1 : 0.85} hat={santa ? 'santa' : undefined} />
    <sprite ref={bubble} visible={false}><spriteMaterial map={bubbleMap} transparent depthWrite={false} fog={false} toneMapped={false} /></sprite>
    <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
      <ringGeometry args={[1.05, 1.3, 32]} /><meshBasicMaterial color="#cbdc99" transparent opacity={0.8} depthWrite={false} />
    </mesh>
  </>;
}

/* ------------------------------------------------------------------ */
/*  草原：地面・木々・雲・仲間の暮らし                              */
/* ------------------------------------------------------------------ */
function World({ game, snow }: { game: Life; snow: boolean }) {
  return <>
    <TukkiLandscape />
    <TukkiVillage />
    <TukkiPlayground game={game} />
    <TukkiAmbient snow={snow} />
  </>;
}

/* ------------------------------------------------------------------ */
/*  画面                                                               */
/* ------------------------------------------------------------------ */
export default function TukkiWorld() {
  const [phase, setPhase] = useState<'intro' | 'playing' | 'help' | 'photo' | 'background' | 'book'>('intro');
  const screen = useRef<HTMLDivElement>(null);
  const backgroundReturn = useRef<'playing' | 'photo'>('playing');
  const ownsFullscreen = useRef(false);
  const [backgroundPhoto, setBackgroundPhoto] = useState(false);
  const { input, setStick, setButton } = useInput(phase === 'playing');
  const [game] = useState(createLife);
  const [clock] = useState(() => createClock(new Date()));
  const [season, setSeason] = useState(() => ({ snow: isSnowSeason(new Date()), santa: isSantaSeason(new Date()) }));
  const [hud, setHud] = useState(() => lifeSnapshot(game));
  const [message, setMessage] = useState<{ name: string; text: string } | null>(null);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [earned, setEarned] = useState<ReadonlySet<string>>(loadMemories);
  const earnedRef = useRef(earned);
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const sound = useRef<TukkiSound | null>(null);
  const [soundOn, setSoundOn] = useState(false);
  const notify = (text: string) => setToast({ id: Date.now(), text });
  // 開発中に、時刻や位置を直接動かして見た目を確かめるための入口（本番のビルドには含まれない）
  useEffect(() => { if (process.env.NODE_ENV !== 'production') (window as unknown as Record<string, unknown>).__tukki = { game, clock, setSeason }; }, [game, clock]);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(null), 3600); return () => window.clearTimeout(timer); }, [toast]);
  useEffect(() => () => sound.current?.dispose(), []);
  useEffect(() => { sound.current?.setMoment(hud.moment); }, [hud.moment]);
  // 音は利用者の操作をきっかけにしか鳴らせない。前回オンにしていた人は、草原へ入るボタンで再開する
  const switchSound = (on: boolean) => {
    if (on && !sound.current) sound.current = createSound();
    sound.current?.setEnabled(on); sound.current?.setMoment(game.moment); setSoundOn(on);
    try { window.localStorage.setItem(SOUND_KEY, on ? '1' : '0'); } catch { /* 保存できなくても鳴らせる */ }
  };
  const enter = () => {
    let wanted = false;
    try { wanted = window.localStorage.getItem(SOUND_KEY) === '1'; } catch { /* 既定のオフで始める */ }
    if (phase === 'intro' && wanted && !soundOn) switchSound(true);
    setPhase('playing');
  };
  // 描画ループから0.1秒ごとに呼ばれる。音・お知らせ・おもいで帳をここでまとめて進める
  const tick = (life: Life) => {
    setHud(lifeSnapshot(life));
    for (const event of life.events.splice(0)) {
      if (event === 'acorns-all') { sound.current?.play('goal'); setMessage({ name: 'どんぐりあつめ', text: `${ACORN_SPOTS.length}こ ぜんぶ見つけたね！ 草原のみんなが手を振っているよ。` }); continue; }
      sound.current?.play(event);
      if (event === 'goal') setMessage({ name: 'あそび場', text: `ゴール！ これで${life.play.goals}回め。みんなが手を振っているよ。` });
      if (event === 'acorn') notify(`🌰 どんぐり ${life.play.acornCount} / ${ACORN_SPOTS.length}`);
    }
    if (phaseRef.current !== 'playing') return;
    const fresh = newMemories(life, earnedRef.current);
    if (!fresh.length) return;
    const next = new Set([...earnedRef.current, ...fresh]);
    earnedRef.current = next; setEarned(next); saveMemories(next); sound.current?.play('memory');
    if (next.size === MEMORIES.length) setMessage({ name: 'おもいで帳', text: 'おもいでが、ぜんぶそろいました。これからも、いつでも遊びにきてね。' });
    else notify(`📖 おもいで：${MEMORIES.find((memory) => memory.id === fresh[0])!.title}`);
  };
  const changeTime = () => {
    const next = nextMoment(momentOf(clock.goal ?? clock.time));
    clock.goal = next.time; notify(`${next.icon} ${next.label}になります`);
  };
  const renderer = useRef<{ gl: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera } | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoCamera, setPhotoCamera] = useState<PhotoCamera>({ distance: 10, height: 1.8, side: 0 });
  const [photoError, setPhotoError] = useState('');
  useEffect(() => {
    if (phase !== 'photo' || photo) return;
    const element = screen.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('canvas')) return;
      event.preventDefault();
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1);
      const zoom = Math.exp(THREE.MathUtils.clamp(pixels, -200, 200) * 0.0018);
      setPhotoCamera((camera) => ({ ...camera, distance: THREE.MathUtils.clamp(camera.distance * zoom, 5, 24) }));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [phase, photo]);
  const shoot = () => {
    const r = renderer.current; if (!r) return;
    try { r.gl.render(r.scene, r.camera); setPhoto(r.gl.domElement.toDataURL('image/png')); setPhotoError(''); game.photos++; }
    catch { setPhotoError('撮影できませんでした。もう一度お試しください。'); }
  };
  const playerPos = useRef(new THREE.Vector3());
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const stickRef = useRef<{ id: number; ox: number; oy: number } | null>(null);
  const [stickUi, setStickUi] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const action = (choice: 'greet' | 'rest') => { if (phase !== 'playing') return; setMessage(interact(game, choice)); setHud(lifeSnapshot(game)); };
  const actionRef = useRef(action); actionRef.current = action;
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.code === 'KeyE' || e.code === 'KeyR') && !e.repeat) { e.preventDefault(); actionRef.current(e.code === 'KeyE' ? 'greet' : 'rest'); } };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => { if (!message) return; const timer = window.setTimeout(() => setMessage(null), 6000); return () => window.clearTimeout(timer); }, [message]);
  const stopInput = () => { setStick(0, 0); setButton(false); stickRef.current = null; drag.current = null; setStickUi(null); input.current.yawDelta = input.current.pitchDelta = 0; };
  const leaveBackground = () => {
    setPhase(backgroundReturn.current);
    if (document.fullscreenElement === screen.current) void document.exitFullscreen().catch(() => {});
    ownsFullscreen.current = false;
  };
  const enterBackground = () => {
    stopInput(); setMessage(null);
    backgroundReturn.current = phase === 'photo' ? 'photo' : 'playing';
    setBackgroundPhoto(phase === 'photo'); setPhase('background');
    // Hiding the HUD also works on devices without the Fullscreen API.
    if (!document.fullscreenElement && screen.current?.requestFullscreen) {
      void screen.current.requestFullscreen().then(() => { ownsFullscreen.current = true; }).catch(() => {});
    }
  };
  useEffect(() => {
    if (phase !== 'background') return;
    const key = (e: KeyboardEvent) => { if (e.code === 'Escape') { e.preventDefault(); leaveBackground(); } };
    const change = () => { if (ownsFullscreen.current && !document.fullscreenElement) { ownsFullscreen.current = false; setPhase(backgroundReturn.current); } };
    window.addEventListener('keydown', key); document.addEventListener('fullscreenchange', change);
    return () => { window.removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', change); };
  }, [phase]);
  const pointerDown = (e: React.PointerEvent) => {
    if (phase !== 'playing' && phase !== 'photo') return;
    if (phase === 'playing' && e.pointerType === 'touch' && e.clientX < window.innerWidth / 2) {
      stickRef.current = { id: e.pointerId, ox: e.clientX, oy: e.clientY }; setStickUi({ x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
    } else drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const pointerMove = (e: React.PointerEvent) => {
    if (phase !== 'playing' && phase !== 'photo') return;
    const stick = stickRef.current;
    if (stick?.id === e.pointerId) {
      let dx = e.clientX - stick.ox, dy = e.clientY - stick.oy; const length = Math.hypot(dx, dy);
      if (length > 60) { dx *= 60 / length; dy *= 60 / length; }
      setStick(dx / 60, dy / 60); setStickUi({ x: stick.ox, y: stick.oy, dx, dy }); return;
    }
    const d = drag.current;
    if (d?.id === e.pointerId) { input.current.yawDelta += (e.clientX - d.x) * 0.005; input.current.pitchDelta += (e.clientY - d.y) * 0.004; drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; }
  };
  const pointerUp = (e: React.PointerEvent) => { if (stickRef.current?.id === e.pointerId) { stickRef.current = null; setStick(0, 0); setStickUi(null); } if (drag.current?.id === e.pointerId) drag.current = null; };
  const pause = () => { stopInput(); setMessage(null); setPhase('help'); };
  return <div ref={screen} aria-label={phase === 'background' ? '背景モード。Escまたはダブルクリックで戻る' : undefined} onDoubleClick={() => { if (phase === 'background') leaveBackground(); }} style={{ position: 'fixed', inset: 0, cursor: phase === 'background' ? 'none' : undefined, background: SKY_BOTTOM, touchAction: 'none', userSelect: 'none', fontFamily: 'system-ui, sans-serif', color: '#43532e' }} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}>
    <style>{`
      .life-stick { display: none; }
      .life-background-button { top: 204px; }
      .life-tools { position: absolute; left: 12px; top: 292px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
      .life-tools button { min-height: 52px; padding: 8px 16px; font-size: 17px; font-weight: 800; white-space: nowrap; }
      .life-toast { position: absolute; top: max(14px, env(safe-area-inset-top)); left: 50%; transform: translateX(-50%); padding: 10px 18px; border-radius: 999px; background: #fffbeaf5; box-shadow: 0 4px 20px #354b2522; font-size: 15px; font-weight: 800; white-space: nowrap; pointer-events: none; animation: life-pop 0.35s ease-out; }
      @keyframes life-pop { from { opacity: 0; transform: translate(-50%, -8px); } to { opacity: 1; transform: translate(-50%, 0); } }
      .book-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: 8px; }
      .book-item { border-radius: 14px; padding: 10px; background: #edf2d9; font-size: 13px; line-height: 1.5; }
      .book-item.todo { background: #f3efdc; color: #8a8468; }
      .book-item span { display: block; font-size: 24px; }
      .life-photo-button { min-width: 168px; min-height: 72px; font-size: 22px; }
      .life-action { width: 184px !important; height: 88px !important; font-size: 23px !important; }
      .life-jump { bottom: 232px !important; min-width: 120px; font-size: 18px; }
      .photo-controls { position: absolute; left: 20px; bottom: 24px; width: 240px; padding: 18px; border-radius: 20px; background: #fffbeae8; pointer-events: auto; box-sizing: border-box; }
      .photo-controls label { display: block; font-size: 14px; margin: 8px 0; }
      .photo-controls input { width: 100%; min-height: 28px; accent-color: #668c43; }
      .photo-controls button { min-height: 44px; width: 100%; }
      .photo-action { min-height: 52px; font-size: 18px; }
      @media (max-width:600px), (max-height:500px), (pointer:coarse) {
        .life-stick { display: block; }
        .life-background-button { top: 176px; }
        .life-tools { top: 236px; gap: 6px; }
        .life-tools button { min-height: 44px; padding: 6px 12px; font-size: 14px; }
        .life-toast { top: 72px; font-size: 13px; }
        .life-photo-button { min-width: 108px; min-height: 48px; font-size: 16px; }
        .life-action { width: 124px !important; height: 68px !important; font-size: 17px !important; }
        .photo-controls { left: 12px; bottom: 132px; width: 180px; padding: 10px; }
        .photo-controls label { font-size: 12px; margin: 2px 0; }
        .photo-action { min-height: 44px; font-size: 14px; }
        .life-jump, .life-subtitle { display: none !important; }
        .life-map { width: 138px !important; }
        .life-title { font-size: 17px !important; }
        .life-message { bottom: 180px !important; }
      }
      @media (max-height:500px) { .life-legend { display: none; } .life-tools { top: max(12px, env(safe-area-inset-top)); left: 284px; flex-direction: row; } .life-toast { top: 64px; } .photo-controls { bottom: 16px; width: 200px; } .life-map { width: 116px !important; } .life-message { bottom: 20px !important; max-width: 45vw !important; } }
    `}</style>
    <Canvas onCreated={({ gl, scene, camera }) => { renderer.current = { gl, scene, camera }; }} shadows="percentage" camera={{ position: [0, 5, 12], fov: 55, near: 0.1, far: 500 }} dpr={[1, 2]}>
      <fog attach="fog" args={[SKY_BOTTOM, 65, 150]} /><TukkiSky clock={clock} target={playerPos} />
      <World game={game} snow={season.snow} /><LifeScene input={input} game={game} clock={clock} onUpdate={tick} playerPos={playerPos} running={phase === 'playing' || phase === 'background'} intro={phase === 'intro'} snow={season.snow} santa={season.santa} photoCamera={phase === 'photo' || (phase === 'background' && backgroundPhoto) ? photoCamera : null} />
    </Canvas>
    {phase === 'playing' && <>
      <div style={{ position: 'absolute', top: 'max(12px, env(safe-area-inset-top))', left: 12, maxWidth: 'calc(100% - 80px)', boxSizing: 'border-box', padding: '10px 14px', borderRadius: 16, background: '#fffbeae8', pointerEvents: 'none' }}>
        <div className="life-title" style={{ fontSize: 20, fontWeight: 800 }}>ツッキーくんの のんびり生活</div>
        <div style={{ fontSize: 12, marginTop: 4 }}>{hud.resting ? 'ひと休み中 ☕' : HUD_LINES[hud.moment]}{(hud.acorns > 0 || hud.goals > 0) && <span style={{ marginLeft: 8, whiteSpace: 'nowrap' }}>{hud.acorns > 0 && `🌰 ${hud.acorns}/${ACORN_SPOTS.length} `}{hud.goals > 0 && `⚽ ${hud.goals}`}</span>}</div>
        <div className="life-subtitle" style={{ fontSize: 11, marginTop: 4 }}>WASDで散歩 · Eであいさつ · Rで休憩 · ドラッグで見回す</div>
      </div>
      <button className="life-photo-button" aria-label="写真モード" onPointerDown={(e) => e.stopPropagation()} onClick={() => { stopInput(); setMessage(null); setPhoto(null); setPhotoError(''); setPhotoCamera({ distance: 10, height: 1.8, side: 0 }); setPhase('photo'); }} style={{ ...buttonStyle, position: 'absolute', left: 12, top: 116, padding: '12px 16px', fontWeight: 800 }}>📷 写真</button>
      <button className="life-photo-button life-background-button" aria-label="全画面の背景モード" title="ボタンを隠して全画面に。Escまたはダブルクリック・ダブルタップで戻る" onPointerDown={(e) => e.stopPropagation()} onClick={enterBackground} style={{ ...buttonStyle, position: 'absolute', left: 12, padding: '12px 16px', fontWeight: 800 }}>⛶ 背景モード</button>
      <div className="life-tools" onPointerDown={(e) => e.stopPropagation()}>
        <button aria-label={`時間を進める。いまは${MOMENTS.find((m) => m.id === hud.moment)!.label}`} title="時間はゆっくり流れます。押すと次の時間帯へ" onClick={changeTime} style={buttonStyle}>{MOMENTS.find((m) => m.id === hud.moment)!.icon} {MOMENTS.find((m) => m.id === hud.moment)!.label}</button>
        <button aria-label={soundOn ? '草原の音を止める' : '草原の音を鳴らす'} aria-pressed={soundOn} onClick={() => switchSound(!soundOn)} style={buttonStyle}>{soundOn ? '🔊 音あり' : '🔈 音なし'}</button>
        <button aria-label={`おもいで帳。${earned.size} / ${MEMORIES.length}`} onClick={() => { stopInput(); setMessage(null); setPhase('book'); }} style={buttonStyle}>📖 {earned.size}/{MEMORIES.length}</button>
      </div>
      {toast && <div key={toast.id} className="life-toast" role="status">{toast.text}</div>}
      <button aria-label="遊び方 / 一時停止" onPointerDown={(e) => e.stopPropagation()} onClick={pause} style={{ ...buttonStyle, position: 'absolute', top: 'max(12px, env(safe-area-inset-top))', right: 12, width: 44, height: 44, fontSize: 22 }}>Ⅱ</button>
      <div className="life-map" style={{ position: 'absolute', top: 78, right: 12, width: 154, padding: 8, borderRadius: 16, background: '#fffbeae8', boxSizing: 'border-box', pointerEvents: 'none' }}>
        <div style={{ fontSize: 11, fontWeight: 800 }}>草原の地図 <span style={{ float: 'right' }}>↑北</span></div>
        <svg viewBox="-64 -64 128 128" role="img" aria-label="草原の地図。青い矢印があなた、丸が仲間、家とベンチ、北のあそび場の場所" style={{ width: '100%', display: 'block', borderRadius: '50%', background: '#dceacb', marginTop: 4 }}>
          <circle r={WORLD_RADIUS} fill="#d6e5bd" stroke="#91aa70" /><path d="M0 -58V58M-50 -29L50 29M-50 29L50 -29" stroke="#f5e5b9" strokeWidth="4" />
          <circle cx={PLAYGROUND.x} cy={PLAYGROUND.z} r={PLAYGROUND.radius} fill="#f1e6bd" stroke="#c9b784" strokeWidth="0.8" />
          <text x={PLAYGROUND.x} y={PLAYGROUND.z + PLAYGROUND.radius + 7} textAnchor="middle" fontSize="7" fontWeight="800" fill="#6c5a35">あそび場</text>
          <circle cx={hud.ball.x} cy={hud.ball.z} r="2" fill="white" stroke="#765329" strokeWidth="0.7" />
          {HOMES.map((p, i) => <path key={i} transform={`translate(${p.x} ${p.z})`} d="M-4 0L0 -5L4 0V5H-4Z" fill={p.color} stroke="#765329" strokeWidth="1" />)}
          {BENCHES.map((p, i) => <rect key={i} x={p.x - 3} y={p.z - 1.5} width="6" height="3" fill="#94734d" />)}
          {hud.actors.slice(1).map((p, i) => <circle key={i} cx={p.x} cy={p.z} r="2.6" fill={TUKKI_COLORS[RESIDENTS[i + 1].color].body} stroke="#765329" strokeWidth="0.7" />)}
          <g transform={`translate(${hud.actors[0].x} ${hud.actors[0].z})`}><circle r="5" fill="white" stroke="#1265ac" /><path transform={`rotate(${hud.actors[0].facing * 180 / Math.PI + 180})`} d="M0 -4L3 3L0 1L-3 3Z" fill="#1265ac" /></g>
        </svg>
        <div className="life-legend" style={{ fontSize: 9, textAlign: 'center', marginTop: 4, whiteSpace: 'nowrap' }}>⌂ 家　▰ ベンチ　● 仲間</div>
      </div>
      <div className="life-stick" role="group" aria-label="移動スティック" style={{ position: 'absolute', left: 'max(24px, env(safe-area-inset-left))', bottom: 'max(28px, env(safe-area-inset-bottom))', width: 120, height: 120, borderRadius: '50%', border: '2px solid #ffffffaa', background: '#fffbea55', touchAction: 'none' }}
        onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); stickRef.current = { id: e.pointerId, ox: r.x + r.width / 2, oy: r.y + r.height / 2 }; e.currentTarget.setPointerCapture(e.pointerId); pointerMove(e); }} onLostPointerCapture={pointerUp}>
        <span style={{ position: 'absolute', top: -24, width: '100%', textAlign: 'center', fontSize: 12, fontWeight: 800, pointerEvents: 'none' }}>お散歩</span>
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 64, color: '#647b4a88', pointerEvents: 'none' }}>＋</div>
        <div style={{ position: 'absolute', left: 36, top: 36, width: 48, height: 48, borderRadius: '50%', background: '#fffbea', border: '2px solid #6b8757', boxSizing: 'border-box', transform: `translate(${(stickUi?.dx ?? 0) * 0.6}px, ${(stickUi?.dy ?? 0) * 0.6}px)`, pointerEvents: 'none' }} />
      </div>
      <div style={{ position: 'absolute', right: 16, bottom: 'max(28px, env(safe-area-inset-bottom))', display: 'grid', gap: 10 }} onPointerDown={(e) => e.stopPropagation()}>
        <button className="life-action" aria-label="あいさつ" disabled={!hud.actions.greet.available} onClick={() => action('greet')} style={{ ...buttonStyle, borderRadius: 22, fontWeight: 800, background: '#fffbea', opacity: hud.actions.greet.available ? 1 : 0.6, cursor: hud.actions.greet.available ? 'pointer' : 'default' }}>💬 あいさつ{!hud.actions.greet.available && <small style={{ display: 'block', fontSize: 11, marginTop: 4 }}>仲間の近くで</small>}</button>
        <button className="life-action" aria-label="休憩" onClick={() => action('rest')} style={{ ...buttonStyle, borderRadius: 22, fontWeight: 800, background: '#ffe3a1' }}>☕ {hud.actions.rest.label}</button>
      </div>
      <button className="life-jump" aria-label="ジャンプ" onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setButton(true); }} onPointerUp={() => setButton(false)} onPointerCancel={() => setButton(false)} onLostPointerCapture={() => setButton(false)} style={{ ...buttonStyle, position: 'absolute', right: 16, bottom: 140, padding: 10 }}>ジャンプ</button>
      {message && <div className="life-message" role="status" style={{ position: 'absolute', bottom: 32, left: '50%', transform: 'translateX(-50%)', width: 'min(80vw, 420px)', maxWidth: '80vw', padding: '14px 18px', background: '#fffbeaf5', borderRadius: 18, boxShadow: '0 4px 20px #354b2522', boxSizing: 'border-box', pointerEvents: 'none' }}><strong style={{ fontSize: 13 }}>{message.name}</strong><div style={{ fontSize: 14, lineHeight: 1.7, marginTop: 5 }}>{message.text}</div></div>}
    </>}
    {phase === 'photo' && <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', top: 16, left: 16, right: 16, display: 'flex', justifyContent: 'space-between', gap: 12 }}>
        <span style={{ background: '#fffbeae8', borderRadius: 14, padding: 12 }}>写真モード · ドラッグで角度 · ホイールでズーム</span>
        <button onPointerDown={(e) => e.stopPropagation()} onClick={() => { stopInput(); setPhoto(null); setPhase('playing'); }} style={{ ...buttonStyle, padding: 12, pointerEvents: 'auto' }}>散歩に戻る</button>
      </div>
      {!photo && <button className="photo-action" onPointerDown={(e) => e.stopPropagation()} onClick={enterBackground} title="Escまたはダブルクリック・ダブルタップで戻る" style={{ ...buttonStyle, position: 'absolute', right: 16, bottom: 28, padding: 14, pointerEvents: 'auto' }}>⛶ 背景にする</button>}
      {!photo && <aside className="photo-controls" aria-label="撮影カメラの位置" onPointerDown={(e) => e.stopPropagation()}>
        <strong>カメラの位置</strong>
        <label>距離<input aria-label="カメラの距離" type="range" min="5" max="24" step="0.5" value={photoCamera.distance} onChange={(e) => setPhotoCamera((c) => ({ ...c, distance: Number(e.target.value) }))} /></label>
        <label>高さ<input aria-label="カメラの高さ" type="range" min="0.5" max="6" step="0.1" value={photoCamera.height} onChange={(e) => setPhotoCamera((c) => ({ ...c, height: Number(e.target.value) }))} /></label>
        <label>左右の位置<input aria-label="カメラの左右位置" type="range" min="-5" max="5" step="0.1" value={photoCamera.side} onChange={(e) => setPhotoCamera((c) => ({ ...c, side: Number(e.target.value) }))} /></label>
        <button style={buttonStyle} onClick={() => setPhotoCamera({ distance: 10, height: 1.8, side: 0 })}>位置をリセット</button>
      </aside>}
      {!photo && <button aria-label="撮影する" onPointerDown={(e) => e.stopPropagation()} onClick={shoot} style={{ ...buttonStyle, position: 'absolute', bottom: 'max(28px, env(safe-area-inset-bottom))', left: '50%', transform: 'translateX(-50%)', width: 104, height: 104, borderRadius: '50%', fontSize: 18, fontWeight: 800, pointerEvents: 'auto', border: '5px solid white' }}>撮影</button>}
      {photoError && <p role="alert" style={{ background: '#fffbea', padding: 12 }}>{photoError}</p>}
      {photo && <section role="dialog" aria-label="撮影した写真" onPointerDown={(e) => e.stopPropagation()} style={{ position: 'absolute', inset: 0, background: '#233620dd', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 20, pointerEvents: 'auto' }}>
        <img src={photo} alt="自然の中のツッキーくんの写真" style={{ maxWidth: '100%', maxHeight: '65vh', objectFit: 'contain', borderRadius: 12 }} />
        <div style={{ display: 'flex', gap: 12 }}>
          <button className="photo-action" onClick={() => setPhoto(null)} style={{ ...buttonStyle, padding: 14 }}>撮り直す</button>
          <a className="photo-action" href={photo} download={`tukki-${new Date().toISOString().replace(/[:.]/g, '-')}.png`} style={{ ...buttonStyle, textDecoration: 'none', padding: 14, fontWeight: 800, background: '#ffe3a1' }}>写真を保存</a>
          <button className="photo-action" onClick={() => { setPhoto(null); setPhase('playing'); }} style={{ ...buttonStyle, padding: 14 }}>閉じる</button>
        </div>
        <small style={{ color: 'white' }}>スマホでは写真の長押しからも保存できます。</small>
      </section>}
    </div>}
    {phase === 'book' && <div onPointerDown={(e) => e.stopPropagation()} style={{ position: 'absolute', inset: 0, background: '#36564166', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <section role="dialog" aria-modal="true" aria-labelledby="book-title" style={{ width: '100%', maxWidth: 620, maxHeight: '100%', overflowY: 'auto', boxSizing: 'border-box', borderRadius: 28, padding: 'clamp(18px, 4vw, 30px)', background: '#fffbea', boxShadow: '0 20px 60px #142e3933', touchAction: 'pan-y' }}>
        <h2 id="book-title" style={{ fontSize: 24, margin: 0 }}>📖 おもいで帳 <small style={{ fontSize: 15, fontWeight: 400 }}>{earned.size} / {MEMORIES.length}</small></h2>
        <p style={{ fontSize: 13, lineHeight: 1.7, margin: '8px 0 14px' }}>草原で過ごすうちに、少しずつ増えていきます。集めなくても大丈夫。<br /><span style={{ color: '#71814f' }}>記録は、この端末のブラウザの中だけに残ります。</span></p>
        <div className="book-grid">
          {MEMORIES.map((memory) => earned.has(memory.id)
            ? <div key={memory.id} className="book-item"><span>{memory.icon}</span><strong>{memory.title}</strong></div>
            : <div key={memory.id} className="book-item todo"><span style={{ opacity: 0.35 }}>{memory.icon}</span>{memory.hint}</div>)}
        </div>
        <button autoFocus onClick={() => setPhase('playing')} style={{ ...buttonStyle, width: '100%', marginTop: 16, padding: 14, fontWeight: 800, fontSize: 17, background: '#e5bc5d', borderRadius: 16 }}>お散歩に戻る</button>
      </section>
    </div>}
    {(phase === 'intro' || phase === 'help') && <div onPointerDown={(e) => e.stopPropagation()} style={{ position: 'absolute', inset: 0, background: '#36564166', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <section role="dialog" aria-modal="true" aria-labelledby="life-title" style={{ width: '100%', maxWidth: 480, maxHeight: '100%', overflowY: 'auto', boxSizing: 'border-box', borderRadius: 28, padding: 'clamp(22px, 4vw, 34px)', background: '#fffbea', boxShadow: '0 20px 60px #142e3933' }}>
        <div style={{ letterSpacing: 3, fontSize: 12, color: '#8a784e' }}>A SLOW DAY</div><h1 id="life-title" style={{ fontSize: 30, lineHeight: 1.35 }}>ツッキーくんの<br />のんびり生活</h1>
        <p style={{ lineHeight: 1.8 }}>急がなくても、何もしなくても大丈夫。<br />仲間たちと、草原でゆっくり過ごそう。</p>
        <div style={{ background: '#edf2d9', borderRadius: 16, padding: 16, lineHeight: 1.9, fontSize: 14 }}>🌿 好きなところへお散歩<br />💬 仲間の近くで「あいさつ」<br />☕ ベンチや草の上で「ひと休み」<br />🌙 朝・昼・夕方・夜と、時間がゆっくり流れます<br />⚽ 北のあそび場でボールあそび、木の根もとでどんぐり探し<br />📷 好きな景色で写真を撮って保存<br />⛶ 背景モードでボタンを隠して全画面に<br /><span style={{ color: '#71814f' }}>制限時間も、順位もありません。</span></div>
        <p style={{ fontSize: 13, lineHeight: 1.8 }}>スマホ：左下のスティックで移動、右側をドラッグして見回す。右下で「あいさつ」「休憩」を選ぶ。<br />背景モード：Esc、または画面をダブルクリック / ダブルタップで戻る。<br />PC：WASD / 矢印で移動、Eであいさつ、Rで休憩 / 立ち上がる、Spaceでジャンプ。</p>
        <button autoFocus onClick={enter} style={{ ...buttonStyle, width: '100%', padding: 16, fontWeight: 800, fontSize: 18, background: '#e5bc5d', borderRadius: 16 }}>{phase === 'intro' ? '草原へ行く' : 'お散歩に戻る'}</button>
      </section>
    </div>}
  </div>;
}
const buttonStyle: React.CSSProperties = { border: '1px solid #b5c4a1', background: '#fffbea', color: '#43532e', borderRadius: 14, cursor: 'pointer', touchAction: 'none' };
