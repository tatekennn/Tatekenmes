'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { advanceClock, daylight, lampLevel, moonDirection, nightLevel, skyAt, sunDirection, type DayClock, type RGB } from '@/lib/tukki-sky';

const SKY_VERTEX = `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FRAGMENT = `
  uniform vec3 top; uniform vec3 bottom; uniform vec3 sunColor; uniform vec3 sunDir; uniform vec3 moonDir; uniform float night;
  varying vec3 vDir;
  void main(){
    vec3 d = normalize(vDir);
    vec3 color = mix(bottom, top, smoothstep(-0.08, 0.55, d.y));
    float s = max(dot(d, sunDir), 0.0);
    float up = smoothstep(-0.14, 0.02, sunDir.y);
    color += sunColor * (smoothstep(0.9992, 0.9996, s) + pow(s, 28.0) * 0.3 + pow(s, 4.0) * 0.09) * up;
    color += vec3(0.5, 0.62, 1.0) * pow(max(dot(d, moonDir), 0.0), 36.0) * 0.2 * night;
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }`;

const STAR_VERTEX = `
  attribute float phase; uniform float time; uniform float scale; varying float vTwinkle;
  void main(){
    vTwinkle = 0.6 + 0.4 * sin(time * 1.7 + phase * 6.283);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = (1.3 + fract(phase * 7.0) * 2.0) * scale;
  }`;
const STAR_FRAGMENT = `
  uniform float opacity; varying float vTwinkle;
  void main(){
    float d = length(gl_PointCoord - 0.5);
    gl_FragColor = vec4(1.0, 0.97, 0.88, smoothstep(0.5, 0.1, d) * opacity * vTwinkle);
  }`;

function moonTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const glow = ctx.createRadialGradient(128, 128, 30, 128, 128, 128);
  glow.addColorStop(0, 'rgba(255, 244, 200, 0.32)'); glow.addColorStop(1, 'rgba(255, 244, 200, 0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, 256, 256);
  // ツッキーくんのお腹と同じ、細めの三日月
  const moon = document.createElement('canvas'); moon.width = moon.height = 256;
  const m = moon.getContext('2d')!;
  m.fillStyle = '#fff6cf'; m.beginPath(); m.arc(128, 128, 58, 0, Math.PI * 2); m.fill();
  m.globalCompositeOperation = 'destination-out'; m.beginPath(); m.arc(152, 112, 52, 0, Math.PI * 2); m.fill();
  ctx.drawImage(moon, 0, 0);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}

const setColor = (color: THREE.Color, value: RGB) => color.setRGB(value[0], value[1], value[2], THREE.SRGBColorSpace);

// 雲は景色の光に任せず、自分で色を決める（下からあおぐと、かげの面ばかりが見えて灰色に沈むため）
const CLOUD_VERTEX = `
  varying vec3 vNormal; varying vec3 vView; varying float vFar;
  void main(){
    mat3 m = mat3(instanceMatrix);
    // 伸び縮みさせた球でも法線が正しく外を向くよう、軸ごとの拡大率で割る
    vNormal = normalize(mat3(modelMatrix) * (m * (normal / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2])))));
    vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vView = cameraPosition - world.xyz; vFar = length(vView.xz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;
const CLOUD_FRAGMENT = `
  uniform vec3 lit; uniform vec3 shade; uniform vec3 haze; uniform vec3 lightDir;
  varying vec3 vNormal; varying vec3 vView; varying float vFar;
  void main(){
    vec3 n = normalize(vNormal);
    float light = smoothstep(0.2, 0.8, (n.y * 0.5 + 0.5) * 0.74 + max(dot(n, lightDir), 0.0) * 0.4);
    vec3 color = mix(shade, lit, light);
    // ふちをほんのり明るくして、綿のやわらかさを出す
    color += lit * pow(1.0 - max(dot(n, normalize(vView)), 0.0), 2.5) * 0.16;
    // 遠くの雲は空の色にとけこませて、奥行きを出す
    color = mix(color, haze, smoothstep(110.0, 260.0, vFar) * 0.55);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }`;
const WHITE = new THREE.Color('#ffffff'), NIGHT_CLOUD = new THREE.Color('#6b7abd');

/** 底を平らに切った球。これを重ねると、底がそろった「わた雲」になる */
function puffGeometry() {
  const geometry = new THREE.SphereGeometry(1, 20, 12), position = geometry.attributes.position, normal = geometry.attributes.normal;
  const flat = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) >= -PUFF_CUT) continue;
    flat.set(position.getX(i) * 0.3, -1, position.getZ(i) * 0.3).normalize();
    position.setY(i, -PUFF_CUT); normal.setXYZ(i, flat.x, flat.y, flat.z);
  }
  return geometry;
}
const PUFF_CUT = 0.35;

/** わた雲の並び。近くに15、遠くに9。中ほどを大きく、端を小さく、上にもう一段のせる */
function cloudPuffs() {
  const matrices: THREE.Matrix4[] = [], cloud = new THREE.Object3D(), puff = new THREE.Object3D();
  const random = (n: number) => { const value = Math.sin(n * 127.1 + 311.7) * 43758.5453; return value - Math.floor(value); };
  for (let c = 0; c < 24; c++) {
    const far = c >= 15, small = !far && c % 4 === 3;
    const around = (far ? (c - 15) / 9 + 0.04 : c / 15) * Math.PI * 2 + random(c) * 0.3, distance = far ? 150 + random(c + 20) * 60 : 78 + random(c + 20) * 48;
    cloud.position.set(Math.cos(around) * distance, 30 + random(c + 40) * (far ? 26 : 20), Math.sin(around) * distance);
    // 雲の長いほうを、草原を囲む向きにそろえる
    cloud.rotation.y = -around + Math.PI / 2; cloud.scale.setScalar(far ? 10 + random(c + 60) * 5 : small ? 3.4 + random(c + 60) : 5 + random(c + 60) * 4.5); cloud.updateMatrix();
    // y は底の高さ。切り口の分だけ持ち上げて、どの玉も底が同じ高さにそろうようにする
    const add = (x: number, y: number, z: number, r: number) => {
      puff.position.set(x, y + PUFF_CUT * r * 0.86, z); puff.scale.set(r, r * 0.86, r * 0.92); puff.updateMatrix(); matrices.push(cloud.matrix.clone().multiply(puff.matrix));
    };
    const count = small ? 3 : 4 + c % 3, middle = (count - 1) / 2;
    for (let j = 0; j < count; j++) {
      const r = 1.05 - Math.abs(j - middle) / (middle + 0.6) * 0.5 + random(c * 9 + j) * 0.18;
      add((j - middle) * 0.9 + (random(c * 4 + j) - 0.5) * 0.2, 0, (random(c * 5 + j + 3) - 0.5) * 0.4, r);
      if (j > 0) add((j - middle - 0.5) * 0.9, 0, (j % 2 ? 0.55 : -0.55) + (random(c * 6 + j) - 0.5) * 0.2, r * 0.66);
    }
    for (let j = 0; j < (small ? 1 : 1 + c % 2); j++) {
      const r = 0.6 + random(c * 3 + j + 11) * 0.2;
      add((j - 0.4 - c % 2 * 0.35) * 0.95 + (random(c + j) - 0.5) * 0.3, 0.5 + random(c * 7 + j) * 0.2, (random(c * 13 + j) - 0.5) * 0.3, r);
    }
  }
  return matrices;
}

/** 空・太陽と月・星・光をまとめて動かす。時間を進めるのもここ */
export default function TukkiSky({ clock, target }: { clock: DayClock; target: React.MutableRefObject<THREE.Vector3> }) {
  const { scene, camera, gl } = useThree();
  const dome = useRef<THREE.Mesh>(null!), moon = useRef<THREE.Mesh>(null!), stars = useRef<THREE.Points>(null!);
  const sun = useRef<THREE.DirectionalLight>(null!), hemi = useRef<THREE.HemisphereLight>(null!), ambient = useRef<THREE.AmbientLight>(null!);
  const skyUniforms = useMemo(() => ({
    top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() }, sunColor: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, moonDir: { value: new THREE.Vector3(0, -1, 0) }, night: { value: 0 },
  }), []);
  const starUniforms = useMemo(() => ({ time: { value: 0 }, scale: { value: 1 }, opacity: { value: 0 } }), []);
  const starGeometry = useMemo(() => {
    const positions: number[] = [], phases: number[] = [];
    for (let i = 0; i < 520; i++) {
      // 決まった並びにして、開くたびに同じ星空にする
      const u = (i * 0.61803398875) % 1, v = (i * 0.754877666) % 1;
      const y = 0.06 + u * 0.94, around = v * Math.PI * 2, flat = Math.sqrt(1 - y * y);
      positions.push(Math.cos(around) * flat * 270, y * 270, Math.sin(around) * flat * 270);
      phases.push((i * 0.3819660113) % 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('phase', new THREE.Float32BufferAttribute(phases, 1));
    return geometry;
  }, []);
  const moonMap = useMemo(moonTexture, []);
  const clouds = useRef<THREE.InstancedMesh>(null!);
  const puffs = useMemo(cloudPuffs, []);
  const puffShape = useMemo(puffGeometry, []);
  const direction = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const cloudUniforms = useMemo(() => ({
    lit: { value: new THREE.Color() }, shade: { value: new THREE.Color() }, haze: skyUniforms.bottom, lightDir: { value: direction },
  }), [skyUniforms, direction]);
  useEffect(() => {
    puffs.forEach((matrix, i) => clouds.current.setMatrixAt(i, matrix));
    clouds.current.instanceMatrix.needsUpdate = true;
  }, [puffs]);
  useEffect(() => () => { starGeometry.dispose(); moonMap.dispose(); puffShape.dispose(); }, [starGeometry, moonMap, puffShape]);

  useFrame((state, dt) => {
    if (document.hidden) return;
    advanceClock(clock, Math.min(dt, 0.1));
    const time = clock.time, sky = skyAt(time), night = nightLevel(time);
    daylight.time = time; daylight.night = night; daylight.lamp = lampLevel(time);
    const sunDir = sunDirection(time), moonDir = moonDirection(time);

    setColor(skyUniforms.top.value, sky.top); setColor(skyUniforms.bottom.value, sky.bottom); setColor(skyUniforms.sunColor.value, sky.light);
    skyUniforms.sunDir.value.set(...sunDir); skyUniforms.moonDir.value.set(...moonDir); skyUniforms.night.value = night;
    dome.current.position.copy(camera.position);
    if (scene.fog) setColor(scene.fog.color, sky.bottom);

    stars.current.position.copy(camera.position);
    stars.current.visible = night > 0.01;
    starUniforms.time.value = state.clock.getElapsedTime(); starUniforms.opacity.value = night; starUniforms.scale.value = gl.getPixelRatio();

    moon.current.position.set(camera.position.x + moonDir[0] * 255, camera.position.y + moonDir[1] * 255, camera.position.z + moonDir[2] * 255);
    moon.current.lookAt(camera.position);
    const moonGlow = night * THREE.MathUtils.smoothstep(moonDir[1], -0.04, 0.08);
    moon.current.visible = moonGlow > 0.01; (moon.current.material as THREE.MeshBasicMaterial).opacity = moonGlow;

    // 地平線の近くでは光を弱め、太陽と月の入れ替わりで影が飛ばないようにする
    const body = sunDir[1] >= 0 ? sunDir : moonDir, rise = THREE.MathUtils.smoothstep(body[1], 0, 0.16);
    // 真横からの光は影が果てしなく伸びるので、高さに下限を置く
    direction.set(body[0], Math.max(body[1], 0.38), body[2] * 0.55).normalize();
    const p = target.current;
    sun.current.position.set(p.x + direction.x * 36, p.y + direction.y * 36, p.z + direction.z * 36);
    sun.current.target.position.copy(p); sun.current.target.updateMatrixWorld();
    setColor(sun.current.color, sky.light); sun.current.intensity = sky.lightPower * rise;
    setColor(hemi.current.color, sky.hemiSky); setColor(hemi.current.groundColor, sky.hemiGround); hemi.current.intensity = sky.hemiPower;
    ambient.current.intensity = sky.ambient;

    // 雲は空全体がゆっくり回るように流す。日の当たる側は光の色、かげの側は空の色に寄せる
    clouds.current.rotation.y = state.clock.getElapsedTime() * 0.006;
    setColor(cloudUniforms.lit.value, sky.light).lerp(WHITE, 0.5).lerp(NIGHT_CLOUD, night);
    cloudUniforms.shade.value.copy(skyUniforms.top.value).lerp(skyUniforms.bottom.value, 0.35).lerp(cloudUniforms.lit.value, 0.3);
  }, -2);

  return <>
    <mesh ref={dome} frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[300, 32, 16]} />
      <shaderMaterial uniforms={skyUniforms} vertexShader={SKY_VERTEX} fragmentShader={SKY_FRAGMENT} side={THREE.BackSide} depthWrite={false} fog={false} />
    </mesh>
    <points ref={stars} geometry={starGeometry} frustumCulled={false} renderOrder={-9}>
      <shaderMaterial uniforms={starUniforms} vertexShader={STAR_VERTEX} fragmentShader={STAR_FRAGMENT} transparent depthWrite={false} fog={false} />
    </points>
    <mesh ref={moon} frustumCulled={false} renderOrder={-8}>
      <planeGeometry args={[34, 34]} />
      <meshBasicMaterial map={moonMap} transparent depthWrite={false} fog={false} toneMapped={false} />
    </mesh>
    <instancedMesh ref={clouds} args={[puffShape, undefined, puffs.length]} frustumCulled={false}>
      <shaderMaterial uniforms={cloudUniforms} vertexShader={CLOUD_VERTEX} fragmentShader={CLOUD_FRAGMENT} fog={false} />
    </instancedMesh>
    <hemisphereLight ref={hemi} args={['#fff8e4', '#6c9552', 1.2]} />
    <ambientLight ref={ambient} intensity={0.35} />
    <directionalLight ref={sun} intensity={1.6} color="#fff4e0" castShadow shadow-mapSize={[2048, 2048]} shadow-camera-near={1} shadow-camera-far={120}
      shadow-camera-left={-40} shadow-camera-right={40} shadow-camera-top={40} shadow-camera-bottom={-40} shadow-bias={-0.0005} />
  </>;
}
