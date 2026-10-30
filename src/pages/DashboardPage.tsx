// Flow 1 · Dashboard summary + vitals trend
import { useState } from 'react';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import { useVitals } from '../hooks/useVitals';
import SummaryCards from '../components/dashboard/SummaryCards';
import VitalsAlertsList from '../components/dashboard/VitalsAlertsList';
import VitalsPanel from '../components/vitals/VitalsPanel';
import AdmittedPatientPicker from '../components/vitals/AdmittedPatientPicker';
import TimeWindowSelect from '../components/vitals/TimeWindowSelect';
import Button from '../components/common/Button';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import Stack from '../components/common/Stack';
import StatusMessage from '../components/common/StatusMessage';
import Toolbar from '../components/common/Toolbar';

export default function DashboardPage() {
  const summary = useApi(() => hospitalApi.getDashboardSummary(), []);
  const admissions = useApi(() => hospitalApi.listAdmissions('Admitted'), []);

  const [nric, setNric] = useState('');
  const [hours, setHours] = useState(6);
  const vitals = useVitals(nric, hours);

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="Hospital operations at a glance"
        actions={<Button onClick={summary.reload}>Refresh</Button>}
      />
      <Stack>
        <StatusMessage error={summary.error} />
        <SummaryCards summary={summary.data} />

        <Panel title="Vitals alerts" subtitle="Latest readings outside the clinical thresholds">
          <VitalsAlertsList alerts={summary.data?.vitals_alerts ?? []} />
        </Panel>

        <Panel title="Patient vitals trend" subtitle="Live from the MongoDB time-series, refreshed every 15 s">
          <Toolbar>
            <AdmittedPatientPicker admissions={admissions.data ?? []} value={nric} onChange={setNric} />
            <TimeWindowSelect hours={hours} onChange={setHours} />
          </Toolbar>
          <StatusMessage error={admissions.error ?? vitals.error} />
          <VitalsPanel readings={vitals.readings} />
        </Panel>
      </Stack>
    </>
  );
}
