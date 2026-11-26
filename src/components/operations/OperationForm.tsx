import { useEffect, useState, type FormEvent } from 'react';
import { hospitalApi } from '../../api/hospitalApi';
import type { Doctor, OperationRow, Patient, ProcedureCatalogue } from '../../types';
import { isValidNric, NRIC_PATTERN, NRIC_TITLE, normaliseNric } from '../../lib/validation';
import { formatDateTime, toDatetimeLocal } from '../../lib/format';
import { useApi } from '../../hooks/useApi';
import Button from '../common/Button';
import Field from '../common/Field';
import Notice from '../common/Notice';
import form from '../common/Form.module.css';
import styles from './Operations.module.css';

/** 'YYYY-MM-DDTHH:mm' + minutes, in local time. */
export function addMinutes(local: string, mins: number): string {
  const d = new Date(local);
  if (Number.isNaN(d.getTime())) return '';
  d.setMinutes(d.getMinutes() + mins);
  return toDatetimeLocal(d);
}
const hhmm = (t: string) => t.slice(11, 16);

interface OperationFormProps {
  doctors: Doctor[];
  catalogue: ProcedureCatalogue;
  /** Pass to move this operation; omit to schedule a new one. */
  operation?: OperationRow;
  initialDoctorId?: number;
  onDone: (message: string) => void;
  onCancel: () => void;
}

/**
 * HTA 2.5: schedule an operation (patient, surgeon, procedure, room, start, end, cost) or move one.
 * Picking a known procedure fills in its usual cost and length. The day's bookings for the chosen room and surgeon
 * are listed so a clash is easy to avoid; the API refuses any clash anyway (409 naming what is in the way).
 */
export default function OperationForm({ doctors, catalogue, operation, initialDoctorId, onDone, onCancel }: OperationFormProps) {
  const moving = operation !== undefined;
  const toLocal = (t: string) => t.slice(0, 16).replace(' ', 'T');
  const [nric, setNric] = useState(operation?.nric ?? '');
  const [patient, setPatient] = useState<Patient | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [doctorId, setDoctorId] = useState<number | ''>(operation?.doctor_id ?? initialDoctorId ?? '');
  const [procedure, setProcedure] = useState(operation?.procedure_name ?? '');
  const [room, setRoom] = useState(operation?.operating_room ?? catalogue.rooms[0] ?? '');
  const [start, setStart] = useState(operation ? toLocal(operation.scheduled_start) : '');
  const [end, setEnd] = useState(operation ? toLocal(operation.scheduled_end) : '');
  const [cost, setCost] = useState(operation?.cost != null ? String(operation.cost) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (moving) return;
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
      .catch(() => { if (!cancelled) setLookupError('No patient with this NRIC.'); });
    return () => { cancelled = true; };
  }, [nric, moving]);

  const known = catalogue.procedures.find((p) => p.procedure_name.toLowerCase() === procedure.trim().toLowerCase());
  function chooseProcedure(value: string) {
    setProcedure(value);
    const match = catalogue.procedures.find((p) => p.procedure_name.toLowerCase() === value.trim().toLowerCase());
    if (match) {
      if (match.usual_cost !== null) setCost(String(match.usual_cost));
      if (start) setEnd(addMinutes(start, match.usual_minutes));
    }
  }
  function chooseStart(value: string) {
    const length = start && end ? (new Date(end).getTime() - new Date(start).getTime()) / 60000 : known?.usual_minutes ?? 60;
    setStart(value);
    if (value) setEnd(addMinutes(value, length > 0 ? length : 60));
  }

  // What is already booked that day, to avoid clashes
  const day = start.slice(0, 10);
  const schedule = useApi(() => (day ? hospitalApi.getOperatingSchedule(day) : Promise.resolve(null)), [day]);
  const others = (list: OperationRow[] | undefined) => (list ?? []).filter((o) => o.operation_id !== operation?.operation_id);
  const roomDay = others(schedule.data?.by_room.find((r) => r.room === room)?.operations);
  const surgeonDay = others(schedule.data?.by_surgeon.find((s) => s.doctor_id === doctorId)?.operations);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (doctorId === '') return;
    setSaving(true);
    setError(null);
    try {
      if (moving) {
        await hospitalApi.rescheduleOperation(operation.operation_id, {
          scheduled_start: start, scheduled_end: end, operating_room: room,
          ...(doctorId !== operation.doctor_id ? { doctor_id: doctorId } : {}),
        });
        onDone(`Operation ${operation.operation_id} moved to ${room}, ${formatDateTime(start)}.`);
      } else if (patient) {
        const op = await hospitalApi.scheduleOperation({
          nric: patient.nric, doctor_id: doctorId, procedure_name: procedure.trim(), operating_room: room,
          scheduled_start: start, scheduled_end: end, cost: cost === '' ? null : Number(cost),
        });
        onDone(`Scheduled operation ${op.operation_id}: ${op.procedure_name} for ${patient.full_name}, ${room}, ${formatDateTime(start)}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  const listDay = (ops: OperationRow[], show: (o: OperationRow) => string) => (ops.length === 0
    ? <span className={styles.free}>free all day</span>
    : ops.map((o) => <span key={o.operation_id} className={styles.busy}>{hhmm(o.scheduled_start)}–{hhmm(o.scheduled_end)} {show(o)}</span>));

  return (
    <form onSubmit={handleSubmit} className={form.form}>
      <fieldset disabled={saving} className={form.fieldset}>
        <legend className={form.title}>
          {moving
            ? `Move operation ${operation.operation_id}: ${operation.procedure_name} for ${operation.full_name}`
            : 'Schedule an operation'}
        </legend>
        <div className={form.grid}>
          {!moving && (
            <Field label="Patient NRIC" hint={patient ? patient.full_name : lookupError ?? 'Type the full NRIC'}>
              <input required pattern={NRIC_PATTERN} title={NRIC_TITLE} maxLength={9} value={nric}
                onChange={(e) => setNric(e.target.value.toUpperCase())} />
            </Field>
          )}
          <Field label="Surgeon">
            <select required value={doctorId} onChange={(e) => setDoctorId(e.target.value ? Number(e.target.value) : '')}>
              <option value="">Choose a surgeon</option>
              {doctors.filter((d) => !d.resigned_on).map((d) => (
                <option key={d.doctor_id} value={d.doctor_id}>{d.doctor_name}{d.department ? ` (${d.department})` : ''}</option>
              ))}
            </select>
          </Field>
          {!moving && (
            <Field label="Procedure" hint={known ? `Usually ${known.usual_minutes} min` : 'Pick a known one to fill in cost and length'}>
              <input required maxLength={100} list="procedure-list" value={procedure} onChange={(e) => chooseProcedure(e.target.value)} />
            </Field>
          )}
          <Field label="Operating room">
            <select required value={room} onChange={(e) => setRoom(e.target.value)}>
              {catalogue.rooms.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </Field>
          <Field label="Start">
            <input type="datetime-local" required min={toDatetimeLocal(new Date())} value={start} onChange={(e) => chooseStart(e.target.value)} />
          </Field>
          <Field label="End">
            <input type="datetime-local" required min={start || undefined} value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
          {!moving && (
            <Field label="Cost (SGD)">
              <input type="number" min="0" step="0.01" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
            </Field>
          )}
        </div>
        <datalist id="procedure-list">
          {catalogue.procedures.map((p) => <option key={p.procedure_name} value={p.procedure_name} />)}
        </datalist>
        {day && schedule.data && (
          <dl className={styles.dayHint}>
            <dt>{room} on {day}</dt>
            <dd>{listDay(roomDay, (o) => `${o.procedure_name} (${o.doctor_name})`)}</dd>
            {doctorId !== '' && (
              <>
                <dt>Surgeon on {day}</dt>
                <dd>{listDay(surgeonDay, (o) => `${o.procedure_name} in ${o.operating_room ?? 'no room'}`)}</dd>
              </>
            )}
          </dl>
        )}
        {lookupError && !moving && <Notice message={lookupError} kind="error" />}
        <Notice message={error} kind="error" />
        <div className={form.actions}>
          <Button type="submit" variant="primary" disabled={!start || !end || (!moving && !patient)}>
            {saving ? 'Saving…' : moving ? 'Move operation' : 'Schedule operation'}
          </Button>
          <Button onClick={onCancel}>Cancel</Button>
        </div>
      </fieldset>
    </form>
  );
}
