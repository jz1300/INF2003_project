// HTA 4.3 · staff log in before using any page
import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { getSession, saveSession } from '../auth/session';
import { ROUTES } from '../routes';
import Button from '../components/common/Button';
import Field from '../components/common/Field';
import Notice from '../components/common/Notice';
import form from '../components/common/Form.module.css';
import styles from './LoginPage.module.css';

/** Only follow `next` to a page inside this app (no //evil.example redirects). */
function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith(ROUTES.login)
    ? next
    : ROUTES.dashboard;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(
    params.get('expired') ? 'Your session ended. Please log in again.' : null,
  );
  const [saving, setSaving] = useState(false);

  if (getSession()) return <Navigate to={next} replace />;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      saveSession(await hospitalApi.login({ username: username.trim(), password }));
      navigate(next, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPassword('');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className={styles.page}>
      <form className={`${form.form} ${styles.card}`} onSubmit={handleSubmit}>
        <div className={styles.brand}>
          <span className={styles.logo} aria-hidden="true">+</span>
          Hospital Ops
        </div>
        <h1 className={styles.title}>Log in</h1>
        <Notice message={error} kind="error" />
        <Field label="Username">
          <input
            name="username"
            autoComplete="username"
            required
            maxLength={50}
            autoFocus
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </Field>
        <Field label="Password">
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={200}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
    </main>
  );
}
