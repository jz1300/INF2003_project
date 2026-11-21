import { Outlet } from 'react-router';
import Sidebar from './Sidebar';
import styles from './AppLayout.module.css';

/** Shell from Flow 1: sidebar on the left, the active page on the right. */
export default function AppLayout() {
  return (
    <div className={styles.shell}>
      <Sidebar />
      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  );
}
