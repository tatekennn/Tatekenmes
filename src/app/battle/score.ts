const factors = [
  {
    weight: 100,
    count: (value: string) => Array.from(value.replace(/\s/gu, '')).length,
    comments: ['長さの暴力。文字数で押し切った。', '文字数の差が、そのまま圧の差になった。'],
  },
  {
    weight: 170,
    count: (value: string) => (value.normalize('NFD').match(/\u3099/gu) ?? []).length,
    comments: ['濁点の多さで圧が上回った。', '濁点の響きが重い。押し返せなかった。'],
  },
  {
    weight: 140,
    count: (value: string) => (value.match(/[っッー]/gu) ?? []).length,
    comments: ['小さい「ッ」と伸ばし棒が作る間。これも圧だ。', '「ッ」や「ー」の勢いが勝負を決めた。'],
  },
  {
    weight: 120,
    count: (value: string) => (value.match(/\p{Script=Han}/gu) ?? []).length,
    comments: ['漢字の字面が重い。画数が多そうな顔で押し切った。', '漢字の密度でひと押し。字面からして強かった。'],
  },
];

export const formatScore = (value: number) => value.toLocaleString('ja-JP');

export function score(name: string) {
  const normalized = name.normalize('NFKC');
  const points = factors.map(({ weight, count }) => count(normalized) * weight);
  let hash = 0;
  for (const character of normalized) {
    hash = (Math.imul(hash, 31) + (character.codePointAt(0) ?? 0)) >>> 0;
  }
  const base = 400 + points.reduce((sum, point) => sum + point, 0);
  return { name, points, hash, base, value: base + hash % 97 };
}

export function judge(first: string, second: string) {
  const fighters = [score(first), score(second)] as const;
  const [left, right] = fighters;
  if (left.value === right.value) {
    return {
      fighters,
      winnerIndex: null,
      title: '引き分け！',
      comment: '圧が釣り合った。両者、一歩も譲らず。',
      share: `覇気バトル： ${left.name} と ${right.name} が引き分け！（両者 覇気${formatScore(left.value)}）`,
    };
  }
  const winnerIndex = left.value > right.value ? 0 : 1;
  const winner = fighters[winnerIndex];
  const loser = fighters[1 - winnerIndex];
  const strongest = winner.points.reduce(
    (best, point, index) => {
      const advantage = point - loser.points[index];
      return advantage > best.advantage ? { index, advantage } : best;
    },
    { index: -1, advantage: 0 },
  );
  const variants = winner.base > loser.base ? factors[strongest.index]?.comments : undefined;
  return {
    fighters,
    winnerIndex,
    title: `${winner.name}の勝利！`,
    comment: variants
      ? variants[(winner.hash + loser.hash) % variants.length]
      : '文字の並びでわずかに上回った。字面にも僅差はある。',
    share: `覇気バトル： ${winner.name}（覇気${formatScore(winner.value)}）が ${loser.name}（覇気${formatScore(loser.value)}）に勝利！`,
  };
}
