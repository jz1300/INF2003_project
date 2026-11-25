// Flow 4 · live vitals trend; /vitals = pick a patient, /vitals/:nric = their charts
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import { useVitals } from '../hooks/useVitals';
import { breachedVitals, VITAL_LABELS } from '../lib/vitals';
import { formatDateTime } from '../lib/format';
import { paths, ROUTES } from '../routes';
import VitalsPanel from '../components/vitals/VitalsPanel';
import HourlyVitalsPanel from '../components/vitals/HourlyVitalsPanel';
import AdmittedPatientPicker from '../components/vitals/AdmittedPatientPicker';
import TimeWindowSelect from '../components/vitals/TimeWindowSelect';
import Notice from '../components/common/Notice';
import PageHeader from '../components/common/PageHeader';
import Stack from '../components/common/Stack';
import StatusMessage from '../components/common/StatusMessage';
import Toolbar from '../components/common/Toolbar';

export default function VitalsMonitorPage() {
  const { nric = '' } = useParams<{ nric?: string }>();
  const navigate = useNavigate();
  const admissions = useApi(() => hospitalApi.listAdmissions('Admitted'), []);
  const [hours, setHours] = useState(1);
  const { readings, error, loading } = useVitals(nric, hours);

  // Latest reading's breaches, shown above the charts.
  const latest = readings.reduce<(typeof readings)[number] | null>(
    (acc, r) => (!acc || Date.parse(r.timestamp) > Date.parse(acc.timestamp) ? r : acc), null);
  const breaches = latest ? breachedVitals(latest) : [];

  return (
    <>
      <PageHeader title="Vitals monitor" subtitle="Heart rate, SpO₂, blood pressure and temperature per admitted patient" />
      <Stack>
        <Toolbar>
          <AdmittedPatientPicker
            admissions={admissions.data ?? []}
            value={nric}
            onChange={(n) => navigate(n ? paths.vitalsForPatient(n) : ROUTES.vitals)}
          />
          <TimeWindowSelect hours={hours} onChange={setHours} />
        </Toolbar>
        <StatusMessage error={admissions.error} />

        {!nric && <StatusMessage isEmpty emptyText="Select an admitted patient to see their vitals." />}
        {nric && (
          <>
            <StatusMessage loading={loading && readings.length === 0} error={error} />
            {latest && (
              breaches.length === 0
                ? <Notice message={`Latest reading ${formatDateTime(latest.timestamp)}: all vitals within range.`} />
                : <Notice kind="error"
                    message={`ALERT at ${formatDateTime(latest.timestamp)}: ${breaches.map((b) => VITAL_LABELS[b]).join(', ')} out of range.`} />
            )}
            <VitalsPanel readings={readings} />
            <HourlyVitalsPanel nric={nric} />
          </>
        )}
      </Stack>
    </>
  );
}
