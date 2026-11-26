// Flows 2, 4 - pharmacy orders (HTA 2.6): doctors order medication for a patient with its cost,
// and anyone can list a patient's prescriptions. Orders show on the patient's record and are
// offered at checkout (billing preview) until they are billed.
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { getSession } from '../auth/session';
import { useApi } from '../hooks/useApi';
import type { PrescriptionRow } from '../types';
import { formatMoney } from '../lib/format';
import { paths } from '../routes';
import Button from '../components/common/Button';
import DataTable, { type Column } from '../components/common/DataTable';
import Field from '../components/common/Field';
import Notice from '../components/common/Notice';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import Stack from '../components/common/Stack';
import StatusMessage from '../components/common/StatusMessage';
import Toolbar from '../components/common/Toolbar';
import form from '../components/common/Form.module.css';

const columns: Column<PrescriptionRow>[] = [
  { header: 'Rx', render: (p) => p.prescription_id },
  { header: 'Medication', render: (p) => p.medication },
  { header: 'Patient', render: (p) => <Link to={paths.patientRecord(p.nric)}>{p.full_name}</Link> },
  { header: 'Prescribed by', render: (p) => p.doctor_name },
  { header: 'Cost', align: 'right', render: (p) => (p.cost === null ? '—' : formatMoney(p.cost)) },
  { header: 'Billed', render: (p) => (p.invoice_id ? <Link to={paths.invoice(p.invoice_id)}>Invoice #{p.invoice_id}</Link> : 'Not yet') },
];

export default function PharmacyPage() {
  const user = getSession()?.user;
  const canOrder = user?.role === 'admin' || user?.role === 'doctor';
  const ownDoctor = user?.role === 'doctor' ? user.doctor_id : null;

  const [filterNric, setFilterNric] = useState('');
  const [billed, setBilled] = useState<'' | 'yes' | 'no'>('');
  const prescriptions = useApi(() => hospitalApi.listPrescriptions({ nric: filterNric, billed }), [filterNric, billed]);
  const doctors = useApi(() => hospitalApi.listDoctors(), []);
  const patients = useApi(() => hospitalApi.listPatients(), []);
  const medications = useApi(() => hospitalApi.listMedications(), []);

  const [nric, setNric] = useState('');
  const [doctorId, setDoctorId] = useState<number | ''>(ownDoctor ?? '');
  const [medication, setMedication] = useState('');
  const [cost, setCost] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  function chooseMedication(value: string) {
    setMedication(value);
    const known = medications.data?.find((m) => m.medication.toLowerCase() === value.trim().toLowerCase());
    if (known && known.usual_cost !== null) setCost(known.usual_cost.toFixed(2));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!nric || doctorId === '' || !medication.trim() || cost === '') return;
    setSubmitting(true);
    setFormError(null);
    setSaved(null);
    try {
      const rx = await hospitalApi.createPrescription({
        nric, doctor_id: doctorId, medication: medication.trim(), cost: Number(cost),
      });
      const who = patients.data?.find((p) => p.nric === nric)?.full_name ?? nric;
      setSaved(`Ordered ${rx.medication} (${formatMoney(Number(cost))}) for ${who}. It will be offered at checkout.`);
      setMedication('');
      setCost('');
      prescriptions.reload();
      medications.reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create prescription');
    } finally {
      setSubmitting(false);
    }
  }

  const activeDoctors = (doctors.data ?? []).filter((d) => d.resigned_on === null);
  const shown = prescriptions.data ?? [];
  const unbilledTotal = shown.filter((p) => !p.invoice_id).reduce((sum, p) => sum + (p.cost ?? 0), 0);

  return (
    <>
      <PageHeader title="Prescriptions" subtitle="Medication ordered by doctors, with its cost. Unbilled orders are offered at checkout." />
      <Stack>
        {canOrder && (
          <Panel title="Order a prescription">
            <form onSubmit={handleSubmit} className={form.form}>
              <fieldset disabled={submitting} className={form.fieldset}>
                <div className={form.grid}>
                  <Field label="Patient">
                    <select required value={nric} onChange={(e) => setNric(e.target.value)}>
                      <option value="">Choose a patient</option>
                      {(patients.data ?? []).map((p) => <option key={p.nric} value={p.nric}>{p.full_name} ({p.nric})</option>)}
                    </select>
                  </Field>
                  <Field label="Prescribing doctor" hint={ownDoctor ? 'You order as yourself' : undefined}>
                    <select required value={doctorId} disabled={ownDoctor !== null}
                      onChange={(e) => setDoctorId(e.target.value ? Number(e.target.value) : '')}>
                      <option value="">Choose a doctor</option>
                      {activeDoctors.map((d) => <option key={d.doctor_id} value={d.doctor_id}>{d.doctor_name}</option>)}
                    </select>
                  </Field>
                  <Field label="Medication" hint="Pick a known one to fill in its usual price">
                    <input required maxLength={100} list="medication-list" placeholder="e.g. Paracetamol 500mg"
                      value={medication} onChange={(e) => chooseMedication(e.target.value)} />
                  </Field>
                  <Field label="Cost (SGD)">
                    <input required type="number" min="0" max="99999999.99" step="0.01" inputMode="decimal"
                      value={cost} onChange={(e) => setCost(e.target.value)} />
                  </Field>
                </div>
                <datalist id="medication-list">
                  {(medications.data ?? []).map((m) => <option key={m.medication} value={m.medication} />)}
                </datalist>
                <Notice message={formError} kind="error" />
                <Notice message={saved} />
                <div className={form.actions}>
                  <Button type="submit" variant="primary">{submitting ? 'Ordering…' : 'Order prescription'}</Button>
                </div>
              </fieldset>
            </form>
          </Panel>
        )}

        <Panel title="Prescriptions">
          <Toolbar>
            <Field label="Patient">
              <select value={filterNric} onChange={(e) => setFilterNric(e.target.value)}>
                <option value="">All patients</option>
                {(patients.data ?? []).map((p) => <option key={p.nric} value={p.nric}>{p.full_name} ({p.nric})</option>)}
              </select>
            </Field>
            <Field label="Billing">
              <select value={billed} onChange={(e) => setBilled(e.target.value as '' | 'yes' | 'no')}>
                <option value="">Any</option>
                <option value="no">Not billed yet</option>
                <option value="yes">Billed</option>
              </select>
            </Field>
          </Toolbar>
          <StatusMessage loading={prescriptions.loading} error={prescriptions.error ?? doctors.error}
            isEmpty={shown.length === 0} emptyText="No prescriptions." />
          {shown.length > 0 && (
            <>
              <p>{shown.length} order{shown.length === 1 ? '' : 's'} · not billed yet: {formatMoney(unbilledTotal)}</p>
              <DataTable rows={shown} columns={columns} rowKey={(p) => p.prescription_id} />
            </>
          )}
        </Panel>
      </Stack>
    </>
  );
}
