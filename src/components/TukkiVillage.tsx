'use client';
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BENCHES, EASEL, HOMES } from '@/lib/tukki-life';
import { groundHeight } from '@/lib/tukki-game';
import { daylight } from '@/lib/tukki-sky';

/** えかきが描いている、草原の絵 */
function paintingTexture() {
  const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#bfe3f5'; ctx.fillRect(0, 0, 128, 96);
  ctx.fillStyle = '#fff4c2'; ctx.beginPath(); ctx.arc(98, 24, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#9acd64'; ctx.beginPath(); ctx.ellipse(40, 96, 70, 42, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#72ad49'; ctx.beginPath(); ctx.ellipse(110, 100, 60, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4ba7e6'; ctx.beginPath(); ctx.ellipse(58, 62, 9, 12, 0, 0, Math.PI * 2); ctx.fill();
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}

function glowTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255, 214, 140, 1)'); gradient.addColorStop(0.5, 'rgba(255, 196, 110, 0.35)'); gradient.addColorStop(1, 'rgba(255, 190, 100, 0)');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}

export default function TukkiVillage() {
  // 夕方から朝まで灯る明かり。全部の窓と街灯で同じ材質を共有し、毎フレームまとめて明るさを変える
  const lights = useMemo(() => {
    const glow = glowTexture();
    return {
      glow,
      window: new THREE.MeshStandardMaterial({ color: '#a6d9df', emissive: '#ffcf7a', emissiveIntensity: 0 }),
      lantern: new THREE.MeshStandardMaterial({ color: '#fff3cf', emissive: '#ffc766', emissiveIntensity: 0 }),
      pool: new THREE.MeshBasicMaterial({ map: glow, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }),
      halo: new THREE.SpriteMaterial({ map: glow, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }),
    };
  }, []);
  useEffect(() => () => Object.values(lights).forEach((item) => item.dispose()), [lights]);
  const painting = useMemo(paintingTexture, []);
  useEffect(() => () => painting.dispose(), [painting]);
  useFrame(() => {
    const lamp = daylight.lamp;
    lights.window.emissiveIntensity = lamp * 1.5; lights.lantern.emissiveIntensity = lamp * 2.2;
    lights.window.color.set(lamp > 0.5 ? '#ffe2a8' : '#a6d9df');
    lights.pool.opacity = lamp * 0.42; lights.halo.opacity = lamp * 0.75;
    lights.pool.visible = lights.halo.visible = lamp > 0.01;
  });
  return <>
    {HOMES.map((p, i) => <group key={i} position={[p.x, groundHeight(p.x, p.z), p.z]}>
      <mesh position={[0, 2.2, 0]} castShadow receiveShadow><boxGeometry args={[4.8, 4.4, 4]} /><meshStandardMaterial color="#fff0cf" roughness={0.95} /></mesh>
      <mesh position={[0, 5.1, 0]} rotation={[0, Math.PI / 4, 0]} castShadow><coneGeometry args={[4.1, 2.6, 4]} /><meshStandardMaterial color={p.color} roughness={0.85} /></mesh>
      <mesh position={[0, 1.25, 2.03]}><boxGeometry args={[1.25, 2.5, 0.14]} /><meshStandardMaterial color="#9f7651" /></mesh>
      <mesh position={[0.4, 1.2, 2.15]}><sphereGeometry args={[0.1, 12, 8]} /><meshStandardMaterial color="#e7c87a" /></mesh>
      {[-1.6, 1.6].map((x) => <group key={x} position={[x, 2.7, 2.06]}>
        <mesh><boxGeometry args={[1, 1.1, 0.15]} /><meshStandardMaterial color="#8b6747" /></mesh>
        <mesh position={[0, 0, 0.09]} material={lights.window}><boxGeometry args={[0.78, 0.87, 0.08]} /></mesh>
        <mesh position={[0, 0, 0.16]}><boxGeometry args={[0.07, 0.95, 0.06]} /><meshStandardMaterial color="#fff0cf" /></mesh>
      </group>)}
      {/* 玄関灯 */}
      <group position={[0, 3.05, 2.16]}>
        <mesh><boxGeometry args={[0.12, 0.12, 0.3]} /><meshStandardMaterial color="#647365" /></mesh>
        <mesh position={[0, -0.14, 0.12]} material={lights.lantern}><sphereGeometry args={[0.16, 12, 10]} /></mesh>
        <sprite position={[0, -0.14, 0.2]} scale={1.6} material={lights.halo} />
      </group>
      <mesh position={[0, 0.3, 4]} rotation={[-Math.PI / 2, 0, 0]} material={lights.pool} renderOrder={2}><planeGeometry args={[8, 6]} /></mesh>
      <mesh position={[0, 0.12, 3.2]} receiveShadow><boxGeometry args={[2.3, 0.24, 1.7]} /><meshStandardMaterial color="#c7b698" /></mesh>
      {[-2.5, 2.5].map((x) => <group key={x} position={[x, 0.3, 2.5]}>
        <mesh><cylinderGeometry args={[0.55, 0.4, 0.6, 10]} /><meshStandardMaterial color="#cb936c" /></mesh>
        {[0, 1, 2].map((n) => <group key={n} position={[(n - 1) * 0.25, 0.5 + n * 0.1, 0]}>
          <mesh><cylinderGeometry args={[0.04, 0.04, 0.7, 6]} /><meshStandardMaterial color="#789255" /></mesh>
          <mesh position={[0, 0.4, 0]}><sphereGeometry args={[0.21, 10, 8]} /><meshStandardMaterial color={['#f3acb2', '#edcf77', '#cbb3dd'][i]} /></mesh>
        </group>)}
      </group>)}
    </group>)}
    {BENCHES.map((p, i) => <group key={i} position={[p.x, groundHeight(p.x, p.z), p.z]}>
      {[0, 1, 2].map((n) => <mesh key={n} position={[0, 0.72, (n - 1) * 0.35]} castShadow><boxGeometry args={[3.4, 0.18, 0.3]} /><meshStandardMaterial color="#b78c58" /></mesh>)}
      {[1.27, 1.62].map((y) => <mesh key={y} position={[0, y, -0.65]} castShadow><boxGeometry args={[3.4, 0.28, 0.16]} /><meshStandardMaterial color="#b78c58" /></mesh>)}
      {[-1.3, 1.3].map((x) => <group key={x}>
        <mesh position={[x, 0.36, 0]} castShadow><boxGeometry args={[0.16, 0.72, 1.1]} /><meshStandardMaterial color="#647365" /></mesh>
        <mesh position={[x, 1.22, -0.65]} castShadow><boxGeometry args={[0.14, 1.4, 0.14]} /><meshStandardMaterial color="#647365" /></mesh>
      </group>)}
      {/* 街灯は背もたれのすぐ後ろに立てる。ベンチの当たり判定の内側なので、誰もぶつからない */}
      <group position={[0, 0, -0.95]}>
        <mesh position={[0, 2.3, 0]} castShadow><cylinderGeometry args={[0.07, 0.1, 4.6, 8]} /><meshStandardMaterial color="#647365" /></mesh>
        <mesh position={[0, 0.12, 0]}><cylinderGeometry args={[0.2, 0.26, 0.24, 10]} /><meshStandardMaterial color="#647365" /></mesh>
        <mesh position={[0, 4.55, 0.3]}><boxGeometry args={[0.07, 0.07, 0.75]} /><meshStandardMaterial color="#647365" /></mesh>
        <mesh position={[0, 4.42, 0.62]}><coneGeometry args={[0.3, 0.2, 8]} /><meshStandardMaterial color="#647365" /></mesh>
        <mesh position={[0, 4.18, 0.62]} material={lights.lantern}><sphereGeometry args={[0.2, 14, 10]} /></mesh>
        <sprite position={[0, 4.18, 0.62]} scale={2.6} material={lights.halo} />
      </group>
      <mesh position={[0, 0.09, 0.8]} rotation={[-Math.PI / 2, 0, 0]} material={lights.pool} renderOrder={2}><planeGeometry args={[11, 11]} /></mesh>
    </group>)}
    <group position={[EASEL.x, groundHeight(EASEL.x, EASEL.z), EASEL.z]} rotation={[0, EASEL.facing, 0]}>
      {[-0.42, 0.42].map((x) => <mesh key={x} position={[x, 1.05, 0.1]} rotation={[0.14, 0, x * -0.28]} castShadow><boxGeometry args={[0.07, 2.2, 0.07]} /><meshStandardMaterial color="#977041" /></mesh>)}
      <mesh position={[0, 1.05, -0.38]} rotation={[-0.32, 0, 0]} castShadow><boxGeometry args={[0.07, 2.2, 0.07]} /><meshStandardMaterial color="#977041" /></mesh>
      <mesh position={[0, 0.98, 0.2]}><boxGeometry args={[1.25, 0.07, 0.16]} /><meshStandardMaterial color="#977041" /></mesh>
      <mesh position={[0, 1.52, 0.2]} rotation={[-0.14, 0, 0]} castShadow><boxGeometry args={[1.3, 1, 0.06]} /><meshStandardMaterial color="#fffdf5" /></mesh>
      <mesh position={[0, 1.52, 0.236]} rotation={[-0.14, 0, 0]}><planeGeometry args={[1.16, 0.86]} /><meshStandardMaterial map={painting} roughness={1} /></mesh>
    </group>
    <group position={[13, groundHeight(13, 8) + 0.06, 8]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[5, 3.8]} /><meshStandardMaterial color="#eed5ba" /></mesh>
      {[-1.5, -0.5, 0.5, 1.5].map((x) => <mesh key={x} position={[x, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.3, 3.8]} /><meshStandardMaterial color="#d4a49a" /></mesh>)}
      <mesh position={[0, 0.45, 0]}><cylinderGeometry args={[0.55, 0.7, 0.8, 12]} /><meshStandardMaterial color="#b88a53" /></mesh>
    </group>
  </>;
}
