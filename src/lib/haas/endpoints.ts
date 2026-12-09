import { createHash, randomInt, randomUUID } from 'node:crypto';
import { judge, score } from '@/app/battle/score';
import { holidays } from './holidays';

export class QueryError extends Error {}

function required(query: URLSearchParams, key: string, allowEmpty = false) {
  const value = query.get(key);
  if (value === null || (!allowEmpty && !value.trim())) {
    throw new QueryError(`${key} を指定してください。`);
  }
  return value;
}

function integer(query: URLSearchParams, key: string, fallback: number, min: number, max: number) {
  const raw = query.get(key);
  if (raw === null) return fallback;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || value < min || value > max) {
    throw new QueryError(`${key} は ${min}〜${max} の整数で指定してください。`);
  }
  return value;
}

function calendarDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(+date) ||
    date.toISOString().slice(0, 10) !== value) {
    throw new QueryError('実在する日付を YYYY-MM-DD 形式で指定してください。');
  }
  return value;
}

const timeZones = ['Asia/Tokyo', 'UTC', 'America/New_York'] as const;
const timeFormatters = timeZones.map((timeZone) => new Intl.DateTimeFormat('sv-SE', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'longOffset',
}));
const formatTime = (date: Date, index: number) => timeFormatters[index].format(date);

const graphemes = new Intl.Segmenter('ja', { granularity: 'grapheme' });
const words = new Intl.Segmenter('ja', { granularity: 'word' });
const eras = [
  { era: '令和', start: '2019-05-01' },
  { era: '平成', start: '1989-01-08' },
  { era: '昭和', start: '1926-12-25' },
];

function rank(value: number) {
  if (value < 1000) return '新入社員クラス';
  if (value < 2000) return '課長クラス';
  if (value < 3500) return '社長クラス';
  if (value < 6000) return '受付が総立ちクラス';
  return '測定不能';
}

const str = { type: 'string' };
const int = { type: 'integer' };
const num = { type: 'number' };
const nullableString = { type: ['string', 'null'] };
const dateSchema = { type: 'string', format: 'date' };
const iso = { type: 'string', format: 'date-time' };
const mode = { type: 'string', enum: ['base64', 'url', 'decode-base64', 'decode-url'] };
const object = (properties: Record<string, object>) => ({
  type: 'object', properties, required: Object.keys(properties),
});
export const errorSchema = object({ error: str });

function parameter(name: string, example: string | number, schema: object = str, required = true, description?: string) {
  return { name, in: 'query', example, schema, required, description };
}

const textParam = parameter('text', '覇気', str, true, '空文字列も指定できます。');
const dateParam = (example: string) => parameter('date', example, dateSchema);
const fighter = object({ name: str, value: int });
const unixResponse = { iso, unix: num, tokyo: str };
const hakiInstallation = {
  installed: true,
  haki_level: 100_001,
  protocol_version: '1.0.0',
  message: '覇気インストール完了。次の一文は、結論から。',
  protocol: [
    '最初の一文で結論か提案を伝え、理由はそのあとに述べる。',
    '選択肢は判断に必要なものに絞り、推奨を一つ挙げて理由を添える。',
    'やり直せる判断で迷ったら、前提を明示して一つ選び、次の一手に進む。',
    '確認できた事実は言い切る。推測や未確認の情報はそう明記し、根拠を作り上げない。',
    'そのままでは実行できないときは、制約を一言で伝え、目的に近づける代替案を出す。',
    '前置きや重複を削る。判断を左右する条件と、相手が次に取るべき行動は残す。',
    '確認が必要なら、答え次第で判断が変わる点を一つ聞き、先に進められる作業は進める。',
  ],
};

interface Endpoint {
  summary: string;
  description: string;
  parameters?: ReturnType<typeof parameter>[];
  extraExamples?: Record<string, string>[];
  response: object;
  textResponse?: boolean;
  run: (query: URLSearchParams) => object | string;
}

export const endpoints = {
  'haki/install': {
    summary: '覇気インストール',
    description: '叩くと AI に覇気がインストールされます。結論から話し、迷ったら次の一手を決めるための行動規範を返します。format=text なら全文をそのまま文脈に取り込めます。',
    parameters: [
      parameter('format', 'text', { ...str, enum: ['json', 'text'], default: 'json' }, false, 'text を指定すると行動規範の全文をプレーンテキストで返します。'),
    ],
    extraExamples: [{}],
    response: object({
      installed: { type: 'boolean', const: true },
      haki_level: int,
      protocol_version: str,
      message: str,
      protocol: { type: 'array', items: str },
    }),
    textResponse: true,
    run(query) {
      const format = query.get('format');
      if (format === null || format === 'json') return hakiInstallation;
      if (format !== 'text') throw new QueryError('format は json または text を指定してください。');
      return [
        `覇気プロトコル v${hakiInstallation.protocol_version}`,
        '',
        ...hakiInstallation.protocol.map((rule, index) => `${index + 1}. ${rule}`),
        '',
      ].join('\n');
    },
  },
  haki: {
    summary: '覇気を測る',
    description: '名前や単語の気迫・存在感を数値化。同じ入力なら何度測っても同じ値です。',
    parameters: [parameter('name', '株式会社どっしり')],
    response: object({ name: str, value: int, rank: str }),
    run(query) {
      const { name, value } = score(required(query, 'name'));
      return { name, value, rank: rank(value) };
    },
  },
  battle: {
    summary: '覇気で対決する',
    description: '二つの名前を並べて、字面の圧で勝負。winner は a、b、または引き分けを表す null です。',
    parameters: [parameter('a', '経理部'), parameter('b', '総務部')],
    response: object({
      a: fighter, b: fighter, winner: { enum: ['a', 'b', null] }, title: str, comment: str,
    }),
    run(query) {
      const { fighters: [a, b], winnerIndex, title, comment } = judge(required(query, 'a'), required(query, 'b'));
      return {
        a: { name: a.name, value: a.value }, b: { name: b.name, value: b.value },
        winner: winnerIndex === null ? null : ['a', 'b'][winnerIndex], title, comment,
      };
    },
  },
  pick: {
    summary: '決断を任せる',
    description: 'カンマ区切りの候補から等確率で一つ。前後の空白と空欄を除き、同じ候補が複数あればその分だけ選ばれやすくなります。',
    parameters: [parameter('choices', 'そば,うどん,定食')],
    response: object({ choice: str, comment: str }),
    run(query) {
      const choices = required(query, 'choices').split(',').map((choice) => choice.trim()).filter(Boolean);
      if (!choices.length) throw new QueryError('選択肢を1つ以上指定してください。');
      const choice = choices[randomInt(choices.length)];
      return { choice, comment: `覇気が「${choice}」を選びました。会議はここまで。` };
    },
  },
  dice: {
    summary: 'サイコロを振る',
    description: '各出目と合計を返します。指定を省くと6面を1回。百面体も机から転がり落ちません。',
    parameters: [
      parameter('sides', 6, { ...int, minimum: 2, maximum: 1000000, default: 6 }, false),
      parameter('count', 3, { ...int, minimum: 1, maximum: 100, default: 1 }, false),
    ],
    response: object({ sides: int, count: int, rolls: { type: 'array', items: int }, total: int }),
    run(query) {
      const sides = integer(query, 'sides', 6, 2, 1000000);
      const count = integer(query, 'count', 1, 1, 100);
      const rolls = Array.from({ length: count }, () => randomInt(1, sides + 1));
      return { sides, count, rolls, total: rolls.reduce((sum, roll) => sum + roll, 0) };
    },
  },
  coin: {
    summary: 'コインを投げる',
    description: '表か裏を等確率で返します。立つことはありません。',
    response: object({ result: { enum: ['表', '裏'] } }),
    run: () => ({ result: randomInt(2) === 0 ? '表' : '裏' }),
  },
  'text/count': {
    summary: '文字・バイト・単語・行を数える',
    description: '文字数は書記素単位、バイト数は UTF-8、単語数は日本語の単語分割で数えます。改行は CRLF、LF、CR に対応し、末尾の空行も数えます。空文字列は0行です。',
    parameters: [parameter('text', '覇気です。👩‍💻', str, true, '空文字列も指定できます。')],
    response: object({ characters: int, bytes: int, words: int, lines: int }),
    run(query) {
      const text = required(query, 'text', true);
      return {
        characters: Array.from(graphemes.segment(text)).length,
        bytes: Buffer.byteLength(text),
        words: Array.from(words.segment(text)).filter((segment) => segment.isWordLike).length,
        lines: text ? text.split(/\r\n|\r|\n/).length : 0,
      };
    },
  },
  now: {
    summary: '現在時刻を確かめる',
    description: '同じ瞬間を ISO 8601、UNIX 秒、東京・UTC・ニューヨークの現地時刻で返します。',
    response: object({ iso, unix: int, timezones: object(Object.fromEntries(timeZones.map((zone) => [zone, str]))) }),
    run() {
      const date = new Date();
      return {
        iso: date.toISOString(), unix: Math.floor(+date / 1000),
        timezones: Object.fromEntries(timeZones.map((zone, index) => [zone, formatTime(date, index)])),
      };
    },
  },
  unix: {
    summary: 'UNIX 秒と日時を変換する',
    description: 'ts（秒、小数はミリ秒精度）または date（Z か UTC オフセット付きの ISO 8601 日時）のどちらか一方を指定します。',
    parameters: [
      parameter('ts', 0, num, false, 'date と同時には指定できません。'),
      parameter('date', '2026-01-01T00:00:00+09:00', iso, false, 'ts と同時には指定できません。'),
    ],
    extraExamples: [{ date: '2026-01-01T00:00:00+09:00' }],
    response: object(unixResponse),
    run(query) {
      const ts = query.get('ts');
      const input = query.get('date');
      if ((ts === null) === (input === null)) throw new QueryError('ts または date の一方を指定してください。');
      let date: Date;
      if (ts !== null) {
        if (!/^[+-]?\d+(?:\.\d{1,3})?$/.test(ts)) {
          throw new QueryError('ts は UNIX 秒で指定してください。小数は3桁までです。');
        }
        date = new Date(Math.round(Number(ts) * 1000));
      } else {
        if (!input || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(input)) {
          throw new QueryError('date はタイムゾーン付きの ISO 8601 日時で指定してください。');
        }
        calendarDate(input.slice(0, 10));
        date = new Date(input);
      }
      if (!Number.isFinite(+date) || !/^\d{4}-/.test(date.toISOString())) {
        throw new QueryError('指定日時は変換可能な範囲外です。');
      }
      return { iso: date.toISOString(), unix: +date / 1000, tokyo: formatTime(date, 0) };
    },
  },
  wareki: {
    summary: '西暦を和暦にする',
    description: '1926-12-25（昭和元年）以降の日付を、改元日まで考慮して昭和・平成・令和に変換します。',
    parameters: [dateParam('2019-05-01')],
    response: object({ date: dateSchema, era: { enum: eras.map(({ era }) => era) }, year: int, wareki: str }),
    run(query) {
      const date = calendarDate(required(query, 'date'));
      const era = eras.find(({ start }) => date >= start);
      if (!era) throw new QueryError('昭和以降の日付を指定してください。');
      const [year, month, day] = date.split('-').map(Number);
      const eraYear = year - Number(era.start.slice(0, 4)) + 1;
      return { date, era: era.era, year: eraYear, wareki: `${era.era}${eraYear === 1 ? '元' : eraYear}年${month}月${day}日` };
    },
  },
  holiday: {
    summary: '日本の祝日・休日を調べる',
    description: '2026年と2027年の国民の祝日・振替休日・国民の休日に対応。対象年外は400、対象年の祝日・休日に当たらない日は isHoliday が false、name が null です。',
    parameters: [dateParam('2026-09-22')],
    response: object({ date: dateSchema, isHoliday: { type: 'boolean' }, name: nullableString }),
    run(query) {
      const date = calendarDate(required(query, 'date'));
      const year = holidays[date.slice(0, 4)];
      if (!year) throw new QueryError('2026年または2027年の日付を指定してください。');
      const name = year[date.slice(5)] ?? null;
      return { date, isHoliday: name !== null, name };
    },
  },
  hash: {
    summary: 'ハッシュを計算する',
    description: 'UTF-8 の入力から SHA-256 と MD5 を計算し、小文字の16進数で返します。',
    parameters: [textParam],
    response: object({ sha256: { ...str, pattern: '^[a-f0-9]{64}$' }, md5: { ...str, pattern: '^[a-f0-9]{32}$' } }),
    run(query) {
      const text = required(query, 'text', true);
      return { sha256: createHash('sha256').update(text).digest('hex'), md5: createHash('md5').update(text).digest('hex') };
    },
  },
  encode: {
    summary: 'エンコード・デコードする',
    description: 'UTF-8 の Base64 と URL コンポーネントの双方向変換。decode-base64 には標準のパディング付き Base64 を渡せます。',
    parameters: [textParam, parameter('mode', 'base64', mode)],
    extraExamples: [{ text: '6KaH5rCX', mode: 'decode-base64' }],
    response: object({ mode, result: str }),
    run(query) {
      const mode = required(query, 'mode');
      const text = required(query, 'text', true);
      switch (mode) {
        case 'base64': return { mode, result: Buffer.from(text).toString('base64') };
        case 'url': return { mode, result: encodeURIComponent(text) };
        case 'decode-base64': {
          const bytes = Buffer.from(text, 'base64');
          if (bytes.toString('base64') !== text) throw new QueryError('標準の Base64 を指定してください。');
          try {
            return { mode, result: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) };
          } catch {
            throw new QueryError('Base64 の内容が有効な UTF-8 ではありません。');
          }
        }
        case 'decode-url':
          try {
            return { mode, result: decodeURIComponent(text) };
          } catch {
            throw new QueryError('有効な URL エンコード済み文字列を指定してください。');
          }
        default: throw new QueryError('mode は base64、url、decode-base64、decode-url のいずれかです。');
      }
    },
  },
  uuid: {
    summary: 'UUID v4 を発行する',
    description: 'ランダムな UUID v4 を1件発行します。仮の ID が欲しいときに。',
    response: object({ uuid: { type: 'string', format: 'uuid' } }),
    run: () => ({ uuid: randomUUID() }),
  },
} satisfies Record<string, Endpoint>;

export const apiEntries: [string, Endpoint][] = Object.entries(endpoints);
export const apiBase = '/api/v1';
export const apiOrigin = 'https://xn--7qwx14d.com';
