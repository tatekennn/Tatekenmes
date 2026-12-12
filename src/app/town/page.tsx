import type { Metadata } from 'next';
import Link from 'next/link';
import Town from './Town';
import styles from './town.module.css';

const title = '覇気タウン | 覇気.com';
const description = '小さな住民たちが歩き回るドット絵の町。覇気を送って、町を育てよう。';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/town' },
  openGraph: { title, description, url: '/town', locale: 'ja_JP', type: 'website' },
  twitter: { card: 'summary', title, description },
};

export default function TownPage() {
  return (
    <main className={styles.stage}>
      <div className={styles.shell}>
        <Link className={styles.home} href="/">← 覇気.com</Link>
        <header className={styles.header}>
          <h1>覇気タウン</h1>
          <p>小さな住民たちが今日も歩き回る、覇気あふれる町。</p>
        </header>
        <Town />
      </div>
    </main>
  );
}
