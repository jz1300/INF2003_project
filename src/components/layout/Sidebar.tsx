import { NavLink } from 'react-router';
import { NAV_ITEMS } from '../../routes';
import styles from './Sidebar.module.css';

export default function Sidebar() {
  return (
    <nav aria-label="Modules" className={styles.sidebar}>
      <div className={styles.brand}>
        <span className={styles.logo} aria-hidden="true">+</span>
        Hospital Ops
      </div>
      <ul className={styles.list}>
        {NAV_ITEMS.map((item) => (
          <li key={item.to}>
            {/* `end` stops "/" from staying active on every page */}
            <NavLink
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => (isActive ? `${styles.link} ${styles.active}` : styles.link)}
            >
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
