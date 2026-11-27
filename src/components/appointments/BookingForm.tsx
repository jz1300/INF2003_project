import { useEffect, useState, type FormEvent } from 'react';
import { hospitalApi } from '../../api/hospitalApi';
import {
  APPOINTMENT_TYPES, URGENCIES, type AppointmentRow, type AppointmentType, type Doctor, type Patient,
  type SlotSuggestions, type Urgency,
} from '../../types';
import { isValidNric, NRIC_PATTERN, NRIC_TITLE, normaliseNric } from '../../lib/validation';
import { formatDateTime, todayIsoDate } from '../../lib/format';
import Button from '../common/Button';
import Field from '../common/Field';
import Notice from '../common/Notice';
import form from '../common/Form.module.css';
import SlotPicker from './SlotPicker';
import slotStyles from './Appointments.module.css';

/** The next weekday from today (the clinic is closed at weekends). */
export function nextClinicDay(from = new Date()): string {
  const d = new Date(from);
  do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

interface BookingFormProps {
  doctors: Doctor[];
  /** Pass to reschedule this appointment; omit to book a new one. */
  appointment?: AppointmentRow;
  initialNric?: string;
  initialDoctorId?: number;
  onDone: (message: string) => void;
  onCancel: () => void;
}

/**
 * HTA 2.3: book a new appointment, or reschedule one. Pick the patient, the doctor and a day,
 * then one of the doctor's free 30-minute slots (the API offers only slots that are free).
 */
export default function BookingForm({ doctors, appointment, initialNric = '', initialDoctorId, onDone, onCancel }: BookingFormProps) {
  const rescheduling = appointment !== undefined;
  const active = doctors.filter((d) => !d.resigned_on);
  const [nric, setNric] = useState(appointment?.nric ?? initialNric);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [doctorId, setDoctorId] = useState<number | ''>(appointment?.doctor_id ?? initialDoctorId ?? '');
  const [date, setDate] = useState(appointment ? appointment.scheduled_time.slice(0, 10) : nextClinicDay());
  const [time, setTime] = useState('');
  const [type, setType] = useState<AppointmentType>('New');
  const [urgency, setUrgency] = useState<Urgency>('low');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Look the patient up as soon as a full NRIC is typed.
  useEffect(() => {
    if (rescheduling) return;
    const value = normaliseNric(nric);
    setPatient(null);
    setLookupError(null);
    if (!isValidNric(value)) return;
    let cancelled = false;
    hospitalApi.getPatient(value)
      .then((p) => {
        if (cancelled) return;
        if (p.archived_at) setLookupError(`${p.full_name}'s record is archived. An admin must restore it first.`);
        else setPatient(p);
      })
      .catch(() => { if (!cancelled) setLookupError('No patient with this NRIC. Register them on the Patients page first.'); });
    return () => { cancelled = true; };
  }, [nric, rescheduling]);

  // Suggested slots for this patient's condition and urgency (and the chosen doctor, if any).
  const [suggest, setSuggest] = useState<SlotSuggestions | null>(null);
  useEffect(() => {
    if (rescheduling || !patient) { setSuggest(null); return; }
    let cancelled = false;
    hospitalApi.suggestSlots(patient.nric, urgency, doctorId === '' ? undefined : doctorId)
      .then((s) => { if (!cancelled) setSuggest(s); })
      .catch(() => { if (!cancelled) setSuggest(null); });
    return () => { cancelled = true; };
  }, [patient, urgency, doctorId, rescheduling]);

  function pickSuggestion(s: SlotSuggestions['suggestions'][number]) {
    setDoctorId(s.doctor_id);
    setDate(s.time.slice(0, 10));
    setTime(s.time);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!time || doctorId === '') return;
    setSaving(true);
    setError(null);
    try {
      if (rescheduling) {
        await hospitalApi.rescheduleAppointment(appointment.appointment_id, time,
          doctorId !== appointment.doctor_id ? doctorId : undefined);
        onDone(`Appointment ${appointment.appointment_id} moved to ${formatDateTime(time)}.`);
      } else if (patient) {
        const booked = await hospitalApi.bookAppointment({
          nric: patient.nric, doctor_id: doctorId, scheduled_time: time, appointment_type: type, urgency,
        });
        onDone(`Booked appointment ${booked.appointment_id} for ${patient.full_name} on ${formatDateTime(time)}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  const keepTime = appointment && doctorId === appointment.doctor_id ? appointment.scheduled_time.slice(0, 16).replace(' ', 'T') : undefined;

  return (
    <form onSubmit={handleSubmit} className={form.form}>
      <fieldset disabled={saving} className={form.fieldset}>
        <legend className={form.title}>
          {rescheduling
            ? `Reschedule appointment ${appointment.appointment_id}: ${appointment.full_name}, now ${formatDateTime(appointment.scheduled_time)}`
            : 'Book an appointment'}
        </legend>
        <div className={form.grid}>
          {!rescheduling && (
            <Field label="Patient NRIC" hint={patient ? `${patient.full_name}` : lookupError ?? 'Type the full NRIC'}>
              <input required pattern={NRIC_PATTERN} title={NRIC_TITLE} maxLength={9} value={nric}
                onChange={(e) => setNric(e.target.value.toUpperCase())} />
            </Field>
          )}
          <Field label="Doctor">
            <select required value={doctorId} onChange={(e) => { setDoctorId(e.target.value ? Number(e.target.value) : ''); setTime(''); }}>
              <option value="">Choose a doctor</option>
              {active.map((d) => (
                <option key={d.doctor_id} value={d.doctor_id}>{d.doctor_name}{d.department ? ` (${d.department})` : ''}</option>
              ))}
            </select>
          </Field>
          <Field label="Date" hint="Weekdays, 09:00 to 17:00">
            <input type="date" required min={todayIsoDate()} value={date} onChange={(e) => { setDate(e.target.value); setTime(''); }} />
          </Field>
          {!rescheduling && (
            <>
              <Field label="Type">
                <select value={type} onChange={(e) => setType(e.target.value as AppointmentType)}>
                  {APPOINTMENT_TYPES.map((t) => <option key={t} value={t}>{t === 'Referral' ? 'Referral (from a polyclinic)' : t}</option>)}
                </select>
              </Field>
              <Field label="Urgency">
                <select value={urgency} onChange={(e) => setUrgency(e.target.value as Urgency)}>
                  {URGENCIES.map((u) => <option key={u} value={u}>{u[0].toUpperCase() + u.slice(1)}</option>)}
                </select>
              </Field>
            </>
          )}
        </div>
        {suggest && (
          <div>
            <p className={form.label}>
              Suggested for {suggest.urgency} urgency
              {suggest.department ? ` · ${suggest.department} (${suggest.reason})` : ''}
              {suggest.within_window
                ? ` · within ${suggest.within_days} day${suggest.within_days === 1 ? '' : 's'}`
                : ` · nothing free within ${suggest.within_days} day${suggest.within_days === 1 ? '' : 's'}, earliest after that`}
            </p>
            {suggest.suggestions.length === 0 ? <p className={slotStyles.legend}>No free slots in the next 4 weeks.</p> : (
              <div className={slotStyles.suggestions} role="group" aria-label="Suggested slots">
                {suggest.suggestions.map((s) => (
                  <button key={`${s.doctor_id}-${s.time}`} type="button" className={slotStyles.slot}
                    aria-pressed={time === s.time && doctorId === s.doctor_id} onClick={() => pickSuggestion(s)}>
                    {formatDateTime(s.time)} · {s.doctor_name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {doctorId !== '' && date && (
          <div>
            <p className={form.label}>Time</p>
            <SlotPicker doctorId={doctorId} date={date} value={time} onChange={setTime} keepTime={keepTime} />
          </div>
        )}
        {lookupError && !rescheduling && <Notice message={lookupError} kind="error" />}
        <Notice message={error} kind="error" />
        <div className={form.actions}>
          <Button type="submit" variant="primary" disabled={!time || (!rescheduling && !patient)}>
            {saving ? 'Saving…' : rescheduling ? 'Move appointment' : 'Book appointment'}
          </Button>
          <Button onClick={onCancel}>Cancel</Button>
        </div>
      </fieldset>
    </form>
  );
}
