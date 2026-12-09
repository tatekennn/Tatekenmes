import Link from 'next/link';
import styles from './game.module.css';

export const metadata = {
  title: 'ゲーム | 覇気.com',
  description: '覇気で遊べるブラウザゲーム。',
};

export default function GamePage() {
  return (
    <main className={styles.stage}>
      <div className={styles.panel}>
        <Link href="/">← 覇気.com</Link>
        <h1>覇気ゲーム</h1>
        <ul className={styles.list}>
          <li>
            <Link href="/game/mirai">見聞色の足あと</Link>
            <p>光った場所を順番どおりに押す、48秒の記憶ゲーム。</p>
          </li>
          <li>
            <Link href="/hake">覇気の星</Link>
            <p>追尾弾と衝撃波で星を守る3D防衛ゲーム。</p>
          </li>
        </ul>
      </div>
    </main>
  );
}
