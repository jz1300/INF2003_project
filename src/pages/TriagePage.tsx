// Flow 3 · walk-in / emergency: find or register → triage → admit or book
import { useState } from 'react';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import { useSearchParams } from 'react-router';
import type { Admission, Patient } from '../types';
import { paths, ROUTES } from '../routes';
import Button, { LinkButton } from '../components/common/Button';
import Notice from '../components/common/Notice';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import Stack from '../components/common/Stack';
import StatusMessage from '../components/common/StatusMessage';
import PatientLookup from '../components/patients/PatientLookup';
import PatientForm from '../components/patients/PatientForm';
import PatientSummary from '../components/patients/PatientSummary';
import TriageForm from '../components/patients/TriageForm';
import styles from './TriagePage.module.css';

type Step =
  | { kind: 'lookup' }
  | { kind: 'register'; nric: string }
  | { kind: 'triage'; patient: Patient }
  | { kind: 'done'; patient: Patient; visit: Admission };

const STEP_LABELS = ['Find patient', 'Assess', 'Next step'];
const stepIndex = (s: Step) => (s.kind === 'lookup' || s.kind === 'register' ? 0 : s.kind === 'triage' ? 1 : 2);

export default function TriagePage() {
  const [params] = useSearchParams();
  const [step, setStep] = useState<Step>({ kind: 'lookup' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = stepIndex(step);
  // Show the patient's current admission next to the triage form (patients has no status column).
  const triageNric = step.kind === 'triage' ? step.patient.nric : '';
  const triageAdmissions = useApi(
    () => (triageNric ? hospitalApi.listPatientAdmissions(triageNric) : Promise.resolve([])), [triageNric]);
  const patientVisits = triageAdmissions.data?.filter((visit) => visit.nric === triageNric);
  const admitted = patientVisits?.some((visit) => visit.admission_status === 'Admitted');
  const openVisit = patientVisits?.find((visit) =>
    visit.assessed_at && (visit.admission_status === 'Triage' || visit.admission_status === 'Pending'));

  async function saveOutcome(status: 'Pending' | 'Closed') {
    if (step.kind !== 'done') return;
    setSaving(true);
    setError(null);
    try {
      const visit = await hospitalApi.setTriageOutcome(step.visit.admission_id, status);
      setStep({ ...step, visit });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader title="Triage" subtitle="Walk-in and emergency patients" />
      <Stack>
        <ol className={styles.steps} aria-label="Progress">
          {STEP_LABELS.map((label, i) => (
            <li key={label} aria-current={i === current ? 'step' : undefined}
              className={`${styles.step} ${i === current ? styles.current : i < current ? styles.done : ''}`}>
              {label}
            </li>
          ))}
        </ol>

        {step.kind === 'lookup' && (
          <Panel title="Find the patient" subtitle="Search by NRIC. New patients are registered in the next step.">
            <PatientLookup
              initialNric={params.get('nric') ?? ''}
              onFound={(patient) => setStep({ kind: 'triage', patient })}
              onNotFound={(nric) => setStep({ kind: 'register', nric })}
            />
          </Panel>
        )}

        {step.kind === 'register' && (
          <Panel title="New patient" subtitle={`No patient with NRIC ${step.nric}. Register them first.`}>
            <PatientForm
              initialNric={step.nric}
              onSaved={(patient) => setStep({ kind: 'triage', patient })}
              onCancel={() => setStep({ kind: 'lookup' })}
            />
          </Panel>
        )}

        {step.kind === 'triage' && (
          <>
            <Panel title="Patient"><PatientSummary patient={step.patient} admissions={patientVisits} /></Panel>
            <Panel>
              <StatusMessage loading={triageAdmissions.loading} error={triageAdmissions.error} />
              {patientVisits && !triageAdmissions.loading && !triageAdmissions.error && (
                admitted
                  ? <p>This patient is currently admitted.</p>
                  : openVisit
                    ? <Button onClick={() => setStep({ kind: 'done', patient: step.patient, visit: openVisit })}>
                        Continue visit #{openVisit.admission_id}
                      </Button>
                    : <TriageForm patient={step.patient}
                        onDone={(visit) => setStep({ kind: 'done', patient: step.patient, visit })} />
              )}
            </Panel>
          </>
        )}

        {step.kind === 'done' && (
          <Panel title={step.visit.admission_status === 'Triage' ? 'Needs admission?' : `Visit #${step.visit.admission_id}`}>
            <Notice message={
              step.visit.admission_status === 'Closed'
                ? `Visit closed for ${step.patient.full_name}.`
                : step.visit.admission_status === 'Pending'
                  ? `${step.patient.full_name} is waiting for a bed.`
                  : `Triage saved for ${step.patient.full_name} as visit #${step.visit.admission_id}.`
            } />
            <Notice message={error} kind="error" />
            <div className={styles.nextActions}>
              {step.visit.admission_status === 'Triage' && (
                <Button variant="primary" disabled={saving} onClick={() => saveOutcome('Pending')}>Yes, queue for a bed</Button>
              )}
              {step.visit.admission_status === 'Pending' && (
                <LinkButton variant="primary" to={paths.bedsForPatient(step.patient.nric, step.visit.admission_id)}>
                  Choose a bed
                </LinkButton>
              )}
              {step.visit.admission_status !== 'Closed' && (
                <Button disabled={saving} onClick={() => saveOutcome('Closed')}>Close without admission</Button>
              )}
              {step.visit.admission_status === 'Closed' && (
                <LinkButton to={ROUTES.appointments}>Book an appointment</LinkButton>
              )}
              <LinkButton variant="ghost" to={paths.patientRecord(step.patient.nric)}>Open patient record</LinkButton>
              <Button variant="ghost" disabled={saving} onClick={() => {
                setError(null);
                setStep({ kind: 'lookup' });
              }}>Triage another patient</Button>
            </div>
          </Panel>
        )}
      </Stack>
    </>
  );
}
