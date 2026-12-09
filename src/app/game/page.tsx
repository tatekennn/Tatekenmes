import Link from 'next/link';
import HakiRunner from '@/components/HakiRunner';
import styles from './game.module.css';

export const metadata = {
  title: '覇気ダッシュ | 覇気.com',
  description: '覇気をまとって一直線。岩と樽を跳び越える横スクロールゲーム。',
};

export default function GamePage() {
  return (
    <main className={styles.stage}>
      <div className={styles.panel}>
        <Link href="/">← 覇気.com</Link>
        <h1>覇気ダッシュ</h1>
        <p>道はまっすぐ。岩と樽は、跳んでから考えろ。</p>
        <HakiRunner />
      </div>
    </main>
  );
}
