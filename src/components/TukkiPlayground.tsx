'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PLAYGROUND, groundHeight } from '@/lib/tukki-game';
import { ACORN_SPOTS, BALL_RADIUS, GOAL } from '@/lib/tukki-play';
import type { Life } from '@/lib/tukki-life';

function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}
function board(ctx: CanvasRenderingContext2D, title: string, note: string) {
  ctx.fillStyle = '#f8e9bd'; ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#6c502e'; ctx.textAlign = 'center';
  ctx.font = 'bold 60px sans-serif'; ctx.fillText(title, 256, 112);
  ctx.font = '30px sans-serif'; ctx.fillText(note, 256, 176);
}

/** 地面の起伏に沿わせた円い広場 */
function Field() {
  const geometry = useMemo(() => {
    const rings = 10, sides = 48, vertices: number[] = [], indices: number[] = [];
    for (let r = 0; r <= rings; r++) for (let s = 0; s < sides; s++) {
      const radius = PLAYGROUND.radius * r / rings, angle = s / sides * Math.PI * 2;
      const x = PLAYGROUND.x + Math.cos(angle) * radius, z = PLAYGROUND.z + Math.sin(angle) * radius;
      vertices.push(x, groundHeight(x, z) + 0.04, z);
    }
    for (let r = 0; r < rings; r++) for (let s = 0; s < sides; s++) {
      const a = r * sides + s, b = r * sides + (s + 1) % sides, c = a + sides, d = b + sides;
      indices.push(a, b, c, b, d, c);
    }
    const result = new THREE.BufferGeometry();
    result.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    result.setIndex(indices); result.computeVertexNormals(); return result;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} receiveShadow><meshStandardMaterial color="#e6d9ae" roughness={1} /></mesh>;
}

function Goal() {
  const net = useMemo(() => {
    const texture = canvasTexture(64, 64, (ctx) => { ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 5; ctx.strokeRect(0, 0, 64, 64); });
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping; return texture;
  }, []);
  const maps = useMemo(() => {
    const tiled = (repeatX: number, repeatY: number) => { const map = net.clone(); map.repeat.set(repeatX, repeatY); map.needsUpdate = true; return map; };
    return { back: tiled(13, 6), top: tiled(4, 13), side: tiled(4, 6) };
  }, [net]);
  useEffect(() => () => { net.dispose(); Object.values(maps).forEach((map) => map.dispose()); }, [net, maps]);
  const width = GOAL.halfWidth * 2, y = groundHeight(GOAL.x, GOAL.z);
  const netMaterial = (map: THREE.Texture) => <meshStandardMaterial map={map} transparent opacity={0.8} side={THREE.DoubleSide} depthWrite={false} roughness={1} />;
  return <group position={[GOAL.x, y, GOAL.z]}>
    {[-1, 1].map((side) => <mesh key={side} position={[0, GOAL.height / 2, side * GOAL.halfWidth]} castShadow><cylinderGeometry args={[0.13, 0.13, GOAL.height, 12]} /><meshStandardMaterial color="#fffdf5" /></mesh>)}
    <mesh position={[0, GOAL.height, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.13, 0.13, width + 0.26, 12]} /><meshStandardMaterial color="#fffdf5" /></mesh>
    {[-1, 1].map((side) => <mesh key={side} position={[-GOAL.depth, GOAL.height / 2, side * GOAL.halfWidth]}><cylinderGeometry args={[0.07, 0.07, GOAL.height, 8]} /><meshStandardMaterial color="#fffdf5" /></mesh>)}
    <mesh position={[-GOAL.depth, GOAL.height / 2, 0]} rotation={[0, Math.PI / 2, 0]}><planeGeometry args={[width, GOAL.height]} />{netMaterial(maps.back)}</mesh>
    <mesh position={[-GOAL.depth / 2, GOAL.height, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[GOAL.depth, width]} />{netMaterial(maps.top)}</mesh>
    {[-1, 1].map((side) => <mesh key={side} position={[-GOAL.depth / 2, GOAL.height / 2, side * GOAL.halfWidth]}><planeGeometry args={[GOAL.depth, GOAL.height]} />{netMaterial(maps.side)}</mesh>)}
  </group>;
}

function Board({ position, rotation, title, note }: { position: [number, number, number]; rotation: number; title: string; note: string }) {
  const texture = useMemo(() => canvasTexture(512, 256, (ctx) => board(ctx, title, note)), [title, note]);
  useEffect(() => () => texture.dispose(), [texture]);
  return <group position={position} rotation={[0, rotation, 0]}>
    <mesh position={[0, 1, 0]} castShadow><boxGeometry args={[0.18, 2, 0.18]} /><meshStandardMaterial color="#977041" /></mesh>
    <mesh position={[0, 2, 0]} castShadow><boxGeometry args={[2.3, 1.2, 0.16]} /><meshStandardMaterial color="#a37a45" /></mesh>
    <mesh position={[0, 2, 0.086]}><planeGeometry args={[2.12, 1.04]} /><meshStandardMaterial map={texture} roughness={1} /></mesh>
  </group>;
}

function Ball({ game }: { game: Life }) {
  const mesh = useRef<THREE.Mesh>(null!);
  const texture = useMemo(() => canvasTexture(256, 128, (ctx) => {
    ctx.fillStyle = '#fffdf5'; ctx.fillRect(0, 0, 256, 128);
    // ツッキーくんたちの色の水玉
    ['#4ba7e6', '#f59d3e', '#62c749', '#f59fc5', '#a394ed', '#f7d44f'].forEach((color, i) => {
      ctx.fillStyle = color;
      for (let n = 0; n < 2; n++) { ctx.beginPath(); ctx.arc((i * 43 + n * 128 + 20) % 256, 30 + (i % 3) * 34, 15, 0, Math.PI * 2); ctx.fill(); }
    });
  }), []);
  useEffect(() => () => texture.dispose(), [texture]);
  const axis = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const ball = game.play.ball, speed = Math.hypot(ball.vx, ball.vz);
    mesh.current.position.set(ball.x, ball.y, ball.z);
    if (speed > 0.05) mesh.current.rotateOnWorldAxis(axis.set(ball.vz, 0, -ball.vx).normalize(), speed * Math.min(dt, 0.1) / BALL_RADIUS);
  });
  return <mesh ref={mesh} castShadow><sphereGeometry args={[BALL_RADIUS, 28, 20]} /><meshStandardMaterial map={texture} roughness={0.7} /></mesh>;
}

const CONFETTI_COLORS = ['#4ba7e6', '#f59d3e', '#62c749', '#f59fc5', '#a394ed', '#f7d44f'];
/** ゴールのたびに舞う紙ふぶき */
function Confetti({ game }: { game: Life }) {
  const mesh = useRef<THREE.InstancedMesh>(null!);
  const count = 48;
  const pieces = useMemo(() => Array.from({ length: count }, () => ({ x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 })), []);
  const seen = useRef(0), startedAt = useRef(-10);
  const transform = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    CONFETTI_COLORS.forEach((_, c) => { for (let i = c; i < count; i += CONFETTI_COLORS.length) mesh.current.setColorAt(i, new THREE.Color(CONFETTI_COLORS[c])); });
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, []);
  useFrame((_, frame) => {
    const dt = Math.min(frame, 0.1);
    if (game.play.goals > seen.current) {
      seen.current = game.play.goals; startedAt.current = game.elapsed;
      const base = groundHeight(GOAL.x, GOAL.z) + GOAL.height;
      pieces.forEach((piece, i) => {
        const angle = i * 2.39996, power = 2 + (i * 7 % 5);
        piece.x = GOAL.x - 1; piece.y = base; piece.z = GOAL.z + ((i * 13 % 11) / 10 - 0.5) * GOAL.halfWidth * 2;
        piece.vx = Math.cos(angle) * power * 0.6 + 2; piece.vy = 5 + (i * 3 % 7); piece.vz = Math.sin(angle) * power * 0.6; piece.spin = i;
      });
    }
    const active = game.elapsed - startedAt.current < 4;
    mesh.current.visible = active;
    if (!active) return;
    pieces.forEach((piece, i) => {
      // 紙らしく、ひらひらと遅く落とす
      piece.vy = Math.max(piece.vy - 9 * dt, -1.6); piece.vx *= 1 - dt * 0.8; piece.vz *= 1 - dt * 0.8;
      piece.x += piece.vx * dt; piece.y += piece.vy * dt; piece.z += piece.vz * dt; piece.spin += dt * 6;
      transform.position.set(piece.x, piece.y, piece.z); transform.rotation.set(piece.spin, piece.spin * 0.7, i);
      transform.updateMatrix(); mesh.current.setMatrixAt(i, transform.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[undefined, undefined, count]} frustumCulled={false} visible={false}>
    <planeGeometry args={[0.26, 0.16]} /><meshBasicMaterial side={THREE.DoubleSide} toneMapped={false} />
  </instancedMesh>;
}

function Acorns({ game }: { game: Life }) {
  const group = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    group.current.children.forEach((acorn, i) => {
      acorn.visible = !game.play.acorns[i];
      acorn.position.y = groundHeight(ACORN_SPOTS[i].x, ACORN_SPOTS[i].z) + 0.75 + Math.sin(t * 1.8 + i) * 0.12;
      acorn.rotation.y = t * 0.9 + i;
    });
  });
  return <group ref={group}>
    {ACORN_SPOTS.map((spot, i) => <group key={i} position={[spot.x, 0, spot.z]} rotation={[0.25, 0, 0.2]}>
      <mesh scale={[0.3, 0.38, 0.3]} castShadow><sphereGeometry args={[1, 16, 12]} /><meshStandardMaterial color="#c98a45" roughness={0.6} /></mesh>
      <mesh position={[0, 0.2, 0]} scale={[0.33, 0.2, 0.33]}><sphereGeometry args={[1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#7a5230" roughness={1} /></mesh>
      <mesh position={[0, 0.44, 0]}><cylinderGeometry args={[0.03, 0.04, 0.14, 6]} /><meshStandardMaterial color="#7a5230" /></mesh>
    </group>)}
  </group>;
}

export default function TukkiPlayground({ game }: { game: Life }) {
  const signX = PLAYGROUND.x + PLAYGROUND.radius - 0.4, signZ = PLAYGROUND.z + 7.5;
  const scoreZ = GOAL.z - GOAL.halfWidth - 2;
  return <>
    <Field /><Goal /><Ball game={game} /><Confetti game={game} /><Acorns game={game} />
    <Board position={[signX, groundHeight(signX, signZ), signZ]} rotation={0.45} title="あそび場" note="ボールをゴールへ ⚽" />
    <ScoreBoard game={game} position={[GOAL.x + 0.6, groundHeight(GOAL.x + 0.6, scoreZ), scoreZ]} />
  </>;
}

/** ゴール数を書いた看板。数が変わったときだけ描き直す */
function ScoreBoard({ game, position }: { game: Life; position: [number, number, number] }) {
  const texture = useMemo(() => canvasTexture(512, 256, (ctx) => board(ctx, 'ゴール 0', 'いつでも、何回でも')), []);
  useEffect(() => () => texture.dispose(), [texture]);
  const shown = useRef(0);
  useFrame(() => {
    if (game.play.goals === shown.current) return;
    shown.current = game.play.goals;
    board((texture.image as HTMLCanvasElement).getContext('2d')!, `ゴール ${shown.current}`, 'ナイスシュート！'); texture.needsUpdate = true;
  });
  return <group position={position} rotation={[0, Math.PI / 2 - 0.35, 0]}>
    <mesh position={[0, 1, 0]} castShadow><boxGeometry args={[0.18, 2, 0.18]} /><meshStandardMaterial color="#977041" /></mesh>
    <mesh position={[0, 2, 0]} castShadow><boxGeometry args={[2.3, 1.2, 0.16]} /><meshStandardMaterial color="#a37a45" /></mesh>
    <mesh position={[0, 2, 0.086]}><planeGeometry args={[2.12, 1.04]} /><meshStandardMaterial map={texture} roughness={1} /></mesh>
  </group>;
}
