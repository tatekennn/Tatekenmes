import type { Metadata } from 'next';
import { apiBase, apiEntries, apiOrigin } from '@/lib/haas/endpoints';
import styles from './muse.module.css';

export const metadata: Metadata = {
  alternates: { canonical: '/muse' },
  openGraph: {
    title: 'HaaS（Haki as a Service） | 覇気.com',
    description: 'LLM の代わりに、数える・決める・確かめる。',
    url: '/muse',
  },
  title: 'HaaS（Haki as a Service） | 覇気.com',
  description: 'LLM の代わりに、数える・決める・確かめる。覇気.com のエージェント向け API。',
};

function curl(path: string, query: Record<string, string>) {
  const args = Object.entries(query).map(([name, value]) => `--data-urlencode '${name}=${value}'`);
  return args.length ? [`curl -G '${apiOrigin}${apiBase}/${path}'`, ...args].join(' \\\n  ')
    : `curl '${apiOrigin}${apiBase}/${path}'`;
}

export default function MusePage() {
  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <h1>HaaS <span>Haki as a Service</span></h1>
        <p>LLM に昼飯を選ばせると、三つの候補にそれぞれ長所があると言う。覇気なら、ひとつ選ぶ。</p>
        <p>覇気とは、気迫と存在感のこと。名前の覇気を測るついでに、文字数、乱数、時刻など、LLM が外しがちな計算も引き受けます。</p>
        <p>全エンドポイントが認証不要の GET で、標準の応答は JSON です。ブラウザーからも呼び出せます。エラー時は <code>{'{ "error": "…" }'}</code> を返します。</p>
        <p><a href="#haki-install">AI に覇気をインストールする</a></p>
        <a href="/api/openapi.json">OpenAPI 3.1 仕様を見る</a>
      </header>

      <nav className={styles.index} aria-label="エンドポイント一覧">
        {apiEntries.map(([path]) => (
          <a key={path} href={`#${path.replace('/', '-')}`}><code>/{path}</code></a>
        ))}
      </nav>

      <section className={styles.endpoints} aria-label="エンドポイントと curl の例">
        {apiEntries.map(([path, endpoint]) => {
          const example = Object.fromEntries(
            (endpoint.parameters ?? []).filter(({ name }) => path !== 'unix' || name === 'ts')
              .map(({ name, example }) => [name, String(example)]),
          );
          return (
            <article key={path} id={path.replace('/', '-')} className={path === 'haki/install' ? styles.featured : undefined}>
              <h2>{endpoint.summary}</h2>
              <code>GET {apiBase}/{path}</code>
              <p>{endpoint.description}</p>
              {[example, ...(endpoint.extraExamples ?? [])].map((query) => {
                const command = curl(path, query);
                return <pre key={command}><code>{command}</code></pre>;
              })}
            </article>
          );
        })}
      </section>
    </main>
  );
}
