// Flow 3 · walk-in / emergency: find or register → triage → admit or book
import { useState } from 'react';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import { useSearchParams } from 'react-router';
import type { ClinicalNote, Patient } from '../types';
import { paths, ROUTES } from '../routes';
import Button, { LinkButton } from '../components/common/Button';
import Notice from '../components/common/Notice';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import Stack from '../components/common/Stack';
import PatientLookup from '../components/patients/PatientLookup';
import PatientForm from '../components/patients/PatientForm';
import PatientSummary from '../components/patients/PatientSummary';
import TriageForm from '../components/patients/TriageForm';
import styles from './TriagePage.module.css';

type Step =
  | { kind: 'lookup' }
  | { kind: 'register'; nric: string }
  | { kind: 'triage'; patient: Patient }
  | { kind: 'done'; patient: Patient; note: ClinicalNote };

const STEP_LABELS = ['Find patient', 'Assess', 'Next step'];
const stepIndex = (s: Step) => (s.kind === 'lookup' || s.kind === 'register' ? 0 : s.kind === 'triage' ? 1 : 2);

export default function TriagePage() {
  const [params] = useSearchParams();
  const [step, setStep] = useState<Step>({ kind: 'lookup' });
  const current = stepIndex(step);
  // Show the patient's current admission next to the triage form (patients has no status column).
  const triageNric = step.kind === 'triage' ? step.patient.nric : '';
  const triageAdmissions = useApi(
    () => (triageNric ? hospitalApi.listPatientAdmissions(triageNric) : Promise.resolve([])), [triageNric]);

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
            <Panel title="Patient"><PatientSummary patient={step.patient} admissions={triageAdmissions.data} /></Panel>
            <Panel>
              <TriageForm patient={step.patient} onDone={(note) => setStep({ kind: 'done', patient: step.patient, note })} />
            </Panel>
          </>
        )}

        {step.kind === 'done' && (
          <Panel title="Needs admission?">
            <Notice message={`Triage saved for ${step.patient.full_name}.`} />
            <div className={styles.nextActions}>
              <LinkButton variant="primary" to={paths.bedsForPatient(step.patient.nric)}>Yes, admit to a bed</LinkButton>
              <LinkButton to={ROUTES.appointments}>No, book an appointment</LinkButton>
              <LinkButton variant="ghost" to={paths.patientRecord(step.patient.nric)}>Open patient record</LinkButton>
              <Button variant="ghost" onClick={() => setStep({ kind: 'lookup' })}>Triage another patient</Button>
            </div>
          </Panel>
        )}
      </Stack>
    </>
  );
}
