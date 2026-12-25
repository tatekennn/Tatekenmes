export const WORLD_RADIUS = 58;
/** あそび場。住人の散歩道や木から離れた、北の空き地 */
export const PLAYGROUND = { x: -13, z: -41, radius: 9.5 };
export const DECORATION_CLEARINGS = [
  { x: 0, z: -7 }, { x: 0, z: -13 }, { x: 0, z: -19 }, { x: 0, z: -25 },
  ...Array.from({ length: 28 }, (_, i) => {
    const angle = i * 2.399963229728653;
    const radius = 15 + (i % 5) * 8;
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
  }),
];

/** Gentle terrain; the starting plaza stays level. */
export function groundHeight(x: number, z: number) {
  const fade = Math.min(1, Math.max(0, (Math.hypot(x, z) - 7) / 16));
  return fade * (Math.sin(x * 0.065) * Math.sin(z * 0.075) * 1.05 + Math.sin(z * 0.038) * 0.45);
}

export const TREE_SPOTS = Array.from({ length: 120 }, (_, i) => {
  const angle = i * 2.39996323, radius = 23 + i % 7 * 5;
  return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, seed: i };
}).filter((tree) =>
  DECORATION_CLEARINGS.every((spot) => Math.hypot(tree.x - spot.x, tree.z - spot.z) > 4) &&
  [0, Math.PI / 3, -Math.PI / 3].every((angle) => Math.abs(tree.x * Math.cos(angle) - tree.z * Math.sin(angle)) > 4)
).slice(0, 22);
