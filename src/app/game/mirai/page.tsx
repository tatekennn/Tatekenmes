import Link from 'next/link';
import HakiMiraiGame from '@/components/HakiMiraiGame';
import styles from '../game.module.css';

export const metadata = {
  title: '見聞色の足あと | 覇気.com',
  description: '光った場所を順番どおりに押す、48秒の見聞色修行。',
};

export default function MiraiPage() {
  return (
    <main className={styles.stage}>
      <div className={styles.panel}>
        <Link href="/game">← ゲーム一覧</Link>
        <h1>見聞色の足あと</h1>
        <HakiMiraiGame />
      </div>
    </main>
  );
}
