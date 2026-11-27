import { Link } from 'react-router';
import { hospitalApi } from '../../api/hospitalApi';
import { useApi } from '../../hooks/useApi';
import { paths } from '../../routes';
import StatusBadge from '../common/StatusBadge';
import StatusMessage from '../common/StatusMessage';
import styles from './Appointments.module.css';

const hhmm = (t: string) => t.slice(11, 16);

/** HTA 2.3: one doctor's day: every 30-minute slot with its appointment, operation, or "free". */
export default function DoctorDayView({ doctorId, date }: { doctorId: number; date: string }) {
  const day = useApi(() => hospitalApi.getDoctorDay(doctorId, date), [doctorId, date]);
  if (day.loading || day.error || !day.data) return <StatusMessage loading={day.loading} error={day.error} />;
  const { doctor, closed, slots, free, operations } = day.data;
  const booked = slots.filter((s) => s.appointment).length;

  return (
    <>
      <p className={styles.summary}>
        <strong>{doctor.doctor_name}</strong>{doctor.department ? ` · ${doctor.department}` : ''}
        {doctor.resigned_on ? ` · resigned ${doctor.resigned_on}` : ''}
        {closed ? ' · clinic closed (weekend)' : ` · ${booked} appointment${booked === 1 ? '' : 's'}, ${operations.length} operation${operations.length === 1 ? '' : 's'}, ${free} free slot${free === 1 ? '' : 's'}`}
      </p>
      {closed && operations.length === 0 ? null : (
        <ol className={styles.day}>
          {operations.filter((o) => hhmm(o.scheduled_start) < '09:00').map((o) => (
            <li key={`op-early-${o.operation_id}`} className={styles.dayRow}>
              <span className={styles.dayTime}>{hhmm(o.scheduled_start)}</span>
              <span className={`${styles.dayWhat} ${styles.surgery}`}>Surgery: {o.procedure_name} until {hhmm(o.scheduled_end)}</span>
            </li>
          ))}
          {slots.map((s) => (
            <li key={s.time} className={styles.dayRow}>
              <span className={styles.dayTime}>{s.time.slice(11)}</span>
              <span className={styles.dayWhat}>
                {s.appointment ? (
                  <>
                    <Link to={paths.patientRecord(s.appointment.nric)}>{s.appointment.full_name}</Link>
                    <span className={styles.muted}>{s.appointment.appointment_type}</span>
                    <StatusBadge status={s.appointment.urgency} />
                    <StatusBadge status={s.appointment.appointment_status} />
                  </>
                ) : s.operation ? (
                  <span className={styles.surgery}>
                    Surgery: {s.operation.procedure_name}{s.operation.operating_room ? ` (${s.operation.operating_room})` : ''},
                    {' '}{hhmm(s.operation.scheduled_start)} to {hhmm(s.operation.scheduled_end)}
                  </span>
                ) : s.available ? (
                  <span className={styles.free}>Free</span>
                ) : (
                  <span className={styles.muted}>{s.reason === 'resigned' ? 'Not working' : '—'}</span>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
