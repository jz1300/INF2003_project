import { NavLink, useNavigate } from 'react-router';
import { navFor, ROUTES } from '../../routes';
import { clearSession, getSession } from '../../auth/session';
import styles from './Sidebar.module.css';

export default function Sidebar() {
  const navigate = useNavigate();
  const user = getSession()?.user;

  function logOut() {
    clearSession();
    navigate(ROUTES.login, { replace: true });
  }

  return (
    <nav aria-label="Modules" className={styles.sidebar}>
      <div className={styles.brand}>
        <span className={styles.logo} aria-hidden="true">+</span>
        Hospital Ops
      </div>
      <ul className={styles.list}>
        {/* Role-based menu (HTA 1.7): only the modules for this user's role */}
        {navFor(user?.role).map((item) => (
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
      {user && (
        <div className={styles.user}>
          <span className={styles.userName}>{user.username}</span>
          <span className={styles.userRole}>{user.role}</span>
          <button type="button" className={styles.logout} onClick={logOut}>Log out</button>
        </div>
      )}
    </nav>
  );
}
