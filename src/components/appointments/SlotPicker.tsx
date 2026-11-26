import { hospitalApi } from '../../api/hospitalApi';
import { useApi } from '../../hooks/useApi';
import StatusMessage from '../common/StatusMessage';
import styles from './Appointments.module.css';

const REASON: Record<string, string> = {
  booked: 'Already booked',
  surgery: 'Doctor is in surgery',
  past: 'Already passed',
  resigned: 'Doctor has resigned',
};

interface SlotPickerProps {
  doctorId: number;
  date: string;               // YYYY-MM-DD
  value: string;              // selected slot 'YYYY-MM-DDTHH:mm', or ''
  onChange: (time: string) => void;
  /** Treat this time as free (the appointment being rescheduled holds it). */
  keepTime?: string;
}

/** HTA 2.3: the doctor's free 30-minute slots on one day, as buttons. Taken slots are shown but disabled. */
export default function SlotPicker({ doctorId, date, value, onChange, keepTime }: SlotPickerProps) {
  const day = useApi(() => hospitalApi.getDoctorDay(doctorId, date), [doctorId, date]);
  if (day.loading || day.error || !day.data) return <StatusMessage loading={day.loading} error={day.error} />;
  const { closed, slots, free } = day.data;
  if (closed) return <p className={styles.legend}>The clinic is closed at weekends. Choose a weekday.</p>;

  return (
    <div>
      <div className={styles.slots} role="group" aria-label="Free slots">
        {slots.map((s) => {
          const current = keepTime !== undefined && s.time === keepTime;
          return (
            <button
              key={s.time}
              type="button"
              className={styles.slot}
              disabled={!s.available || current}
              aria-pressed={value === s.time}
              title={current ? 'Current time' : s.reason ? REASON[s.reason] : 'Free'}
              onClick={() => onChange(s.time)}
            >
              {s.time.slice(11)}
            </button>
          );
        })}
      </div>
      <p className={styles.legend}>
        {free === 0 ? 'No free slots on this day. Try another date.' : `${free} free slot${free === 1 ? '' : 's'}. Crossed-out times are taken or have passed.`}
      </p>
    </div>
  );
}
