'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { groundHeight } from '@/lib/tukki-game';
import { daylight } from '@/lib/tukki-sky';

// 草原の小さな生きものと天気。昼はちょうちょと鳥、夜はホタル、冬は雪。

const WING_COLORS = ['#fff4d2', '#f5b5ca', '#d6c3ed', '#ffe08a', '#bfe3f5'];

function Butterflies() {
  const group = useRef<THREE.Group>(null!);
  const wing = useMemo(() => { const geometry = new THREE.CircleGeometry(0.2, 10); geometry.scale(1, 1.3, 1); geometry.translate(0.2, 0, 0); geometry.rotateX(-Math.PI / 2); return geometry; }, []);
  useEffect(() => () => wing.dispose(), [wing]);
  // 花の並びと同じ式で、花のそばを舞わせる
  const homes = useMemo(() => Array.from({ length: 12 }, (_, i) => {
    const n = i * 8 + 3, angle = n * 2.39996, radius = 10 + n % 7 * 6;
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, phase: i * 1.7 };
  }), []);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime(), awake = 1 - daylight.night;
    group.current.visible = awake > 0.02;
    if (!group.current.visible) return;
    group.current.children.forEach((child, i) => {
      const home = homes[i], a = t * 0.45 + home.phase;
      const x = home.x + Math.sin(a) * 2.4 + Math.sin(a * 2.3) * 0.6, z = home.z + Math.cos(a * 0.8) * 2.4;
      child.position.set(x, groundHeight(x, z) + 0.9 + Math.sin(t * 1.4 + home.phase) * 0.35, z);
      child.rotation.y = Math.atan2(Math.cos(a) * 2.4, -Math.sin(a * 0.8) * 1.9);
      child.scale.setScalar(awake);
      const flap = 0.25 + Math.abs(Math.sin(t * 9 + home.phase)) * 1.1;
      child.children[0].rotation.z = flap; child.children[1].rotation.z = -flap;
    });
  });
  return <group ref={group}>
    {homes.map((_, i) => <group key={i}>
      {[1, -1].map((side) => <mesh key={side} geometry={wing} scale={[side, 1, 1]}><meshStandardMaterial color={WING_COLORS[i % WING_COLORS.length]} side={THREE.DoubleSide} roughness={1} /></mesh>)}
    </group>)}
  </group>;
}

function Birds() {
  const flock = useRef<THREE.Group>(null!);
  const wing = useMemo(() => { const geometry = new THREE.PlaneGeometry(1.1, 0.34); geometry.translate(0.55, 0, 0); geometry.rotateX(-Math.PI / 2); return geometry; }, []);
  useEffect(() => () => wing.dispose(), [wing]);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime(), awake = 1 - daylight.night;
    flock.current.visible = awake > 0.02;
    if (!flock.current.visible) return;
    flock.current.children.forEach((bird, i) => {
      // ゆるいV字で、草原の上を大きく回る
      const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1, angle = t * 0.06 - row * 0.035;
      const radius = 46 + side * row * 2.2;
      bird.position.set(Math.cos(angle) * radius, 25 + Math.sin(t * 0.4 + i) * 0.8 - row * 0.4, Math.sin(angle) * radius);
      bird.rotation.y = -angle;
      bird.scale.setScalar(awake);
      const flap = Math.sin(t * 6 + i * 0.9) * 0.55;
      bird.children[0].rotation.z = flap; bird.children[1].rotation.z = -flap;
    });
  });
  return <group ref={flock}>
    {Array.from({ length: 7 }, (_, i) => <group key={i}>
      <mesh geometry={wing}><meshBasicMaterial color="#56647a" side={THREE.DoubleSide} /></mesh>
      <mesh geometry={wing} scale={[-1, 1, 1]}><meshBasicMaterial color="#56647a" side={THREE.DoubleSide} /></mesh>
    </group>)}
  </group>;
}

const FIREFLY_VERTEX = `
  attribute float phase; uniform float time; uniform float level; uniform float pixels; varying float vGlow;
  void main(){
    vec3 p = position;
    p.x += sin(time * 0.6 + phase * 40.0) * 0.9; p.y += sin(time * 0.9 + phase * 17.0) * 0.4; p.z += cos(time * 0.5 + phase * 23.0) * 0.9;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float blink = smoothstep(0.15, 1.0, sin(time * 1.5 + phase * 90.0) * 0.5 + 0.5);
    vGlow = blink * level;
    gl_Position = projectionMatrix * mv;
    gl_PointSize = (0.22 + blink * 0.2) * pixels * projectionMatrix[1][1] / -mv.z;
  }`;
const FIREFLY_FRAGMENT = `
  varying float vGlow;
  void main(){
    float d = length(gl_PointCoord - 0.5);
    gl_FragColor = vec4(0.86, 1.0, 0.45, smoothstep(0.5, 0.0, d) * vGlow);
  }`;

function Fireflies() {
  const points = useRef<THREE.Points>(null!);
  const { gl } = useThree();
  const uniforms = useMemo(() => ({ time: { value: 0 }, level: { value: 0 }, pixels: { value: 400 } }), []);
  const geometry = useMemo(() => {
    const positions: number[] = [], phases: number[] = [];
    for (let i = 0; i < 90; i++) {
      const angle = i * 2.39996, radius = 5 + Math.sqrt((i * 37 % 90) / 90) * 38;
      const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
      positions.push(x, groundHeight(x, z) + 0.7 + (i * 0.618 % 1) * 2.2, z); phases.push((i * 0.3819) % 1);
    }
    const result = new THREE.BufferGeometry();
    result.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    result.setAttribute('phase', new THREE.Float32BufferAttribute(phases, 1));
    return result;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(({ clock }) => {
    points.current.visible = daylight.night > 0.02;
    uniforms.time.value = clock.getElapsedTime(); uniforms.level.value = daylight.night; uniforms.pixels.value = gl.domElement.height * 0.5;
  });
  return <points ref={points} geometry={geometry} frustumCulled={false}>
    <shaderMaterial uniforms={uniforms} vertexShader={FIREFLY_VERTEX} fragmentShader={FIREFLY_FRAGMENT} transparent depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
  </points>;
}

const SNOW_VERTEX = `
  attribute float phase; uniform float time; uniform vec3 center; uniform float pixels; varying float vFade;
  const vec3 box = vec3(56.0, 28.0, 56.0);
  void main(){
    vec3 p = position * box;
    p.y = mod(p.y - time * (1.0 + phase * 0.9), box.y);
    p.x += sin(time * 0.7 + phase * 30.0) * 0.8; p.z += cos(time * 0.5 + phase * 20.0) * 0.8;
    // カメラのまわりだけに降らせ、歩いても途切れないよう箱ごと折り返す
    p.xz = mod(p.xz - center.xz + box.xz * 0.5, box.xz) - box.xz * 0.5 + center.xz;
    p.y += center.y - 7.0;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vFade = smoothstep(30.0, 18.0, -mv.z);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = (0.1 + phase * 0.1) * pixels * projectionMatrix[1][1] / -mv.z;
  }`;
const SNOW_FRAGMENT = `
  uniform float bright; varying float vFade;
  void main(){
    float d = length(gl_PointCoord - 0.5);
    gl_FragColor = vec4(vec3(bright), smoothstep(0.5, 0.15, d) * 0.9 * vFade);
  }`;

function Snow() {
  const { gl, camera } = useThree();
  const uniforms = useMemo(() => ({ time: { value: 0 }, center: { value: new THREE.Vector3() }, pixels: { value: 400 }, bright: { value: 1 } }), []);
  const geometry = useMemo(() => {
    const positions: number[] = [], phases: number[] = [];
    for (let i = 0; i < 900; i++) { positions.push((i * 0.61803) % 1, (i * 0.75488) % 1, (i * 0.56984) % 1); phases.push((i * 0.38197) % 1); }
    const result = new THREE.BufferGeometry();
    result.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    result.setAttribute('phase', new THREE.Float32BufferAttribute(phases, 1));
    return result;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(({ clock }) => {
    uniforms.time.value = clock.getElapsedTime(); uniforms.center.value.copy(camera.position);
    uniforms.pixels.value = gl.domElement.height * 0.5; uniforms.bright.value = 1 - daylight.night * 0.25;
  });
  return <points geometry={geometry} frustumCulled={false}>
    <shaderMaterial uniforms={uniforms} vertexShader={SNOW_VERTEX} fragmentShader={SNOW_FRAGMENT} transparent depthWrite={false} fog={false} />
  </points>;
}

export default function TukkiAmbient({ snow }: { snow: boolean }) {
  return <><Butterflies /><Birds /><Fireflies />{snow && <Snow />}</>;
}
