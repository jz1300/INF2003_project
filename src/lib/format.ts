import type { ISODateTime } from '../types';

const moneyFmt = new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' });

export function formatMoney(amount: number): string {
  return moneyFmt.format(amount);
}

export function formatDateTime(iso: ISODateTime | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-SG', { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatDate(iso: string | null): string {
  if (!iso) return '—';
  // A plain DATE ('YYYY-MM-DD') has no time zone: build it in local time so it never shifts a day.
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(iso);
  return d.toLocaleDateString('en-SG', { dateStyle: 'medium' });
}

/** Date → value for <input type="datetime-local"> ('YYYY-MM-DDTHH:mm', local time). */
export function toDatetimeLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** <input type="datetime-local"> value → ISO string in UTC for the API. */
export function datetimeLocalToIso(value: string): ISODateTime {
  return new Date(value).toISOString();
}

/** Today as 'YYYY-MM-DD' (for max= on date-of-birth inputs). */
export function todayIsoDate(): string {
  return toDatetimeLocal(new Date()).slice(0, 10);
}
