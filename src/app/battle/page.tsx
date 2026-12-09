import type { Metadata } from 'next';
import Link from 'next/link';
import Battle from './Battle';
import styles from './battle.module.css';

const title = '覇気バトル | 覇気.com';
const description = '名前でも、ただの単語でも。文字の気迫と存在感で勝負。';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/battle' },
  openGraph: { title, description, url: '/battle', locale: 'ja_JP', type: 'website' },
  twitter: { card: 'summary', title, description },
};

export default function BattlePage() {
  return (
    <main className={styles.stage}>
      <div className={styles.shell}>
        <Link className={styles.home} href="/">← 覇気.com</Link>
        <header className={styles.header}>
          <h1>覇気バトル</h1>
          <p>名前でも、ただの単語でも。文字の気迫と存在感で勝負。</p>
        </header>
        <Battle />
      </div>
    </main>
  );
}
