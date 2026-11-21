// Flow 4 · bed board: admit to available beds, discharge active admissions
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import { OCCUPANCY_STATUSES, type AdmissionWithPatient, type Bed, type OccupancyStatus } from '../types';
import { paths } from '../routes';
import BedBoard from '../components/patients/BedBoard';
import AdmitForm from '../components/patients/AdmitForm';
import Button, { LinkButton } from '../components/common/Button';
import ConfirmDialog from '../components/common/ConfirmDialog';
import Field from '../components/common/Field';
import Notice from '../components/common/Notice';
import PageHeader from '../components/common/PageHeader';
import Stack from '../components/common/Stack';
import StatusMessage from '../components/common/StatusMessage';
import Toolbar from '../components/common/Toolbar';

export default function BedBoardPage() {
  const [params] = useSearchParams();
  const prefillNric = params.get('nric') ?? '';

  const wards = useApi(() => hospitalApi.listWards(), []);
  const beds = useApi(() => hospitalApi.listBeds(), []);
  const admissions = useApi(() => hospitalApi.listAdmissions('Admitted'), []);
  const reloadAll = () => { beds.reload(); admissions.reload(); };

  const [wardFilter, setWardFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<OccupancyStatus | ''>(prefillNric ? 'Available' : '');
  const [admitBed, setAdmitBed] = useState<Bed | null>(null);
  const [discharging, setDischarging] = useState<AdmissionWithPatient | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; kind: 'success' | 'error'; checkoutId?: number } | null>(null);

  async function confirmDischarge() {
    if (!discharging) return;
    setBusy(true);
    try {
      await hospitalApi.dischargePatient(discharging.admission_id, { datetime_out: new Date().toISOString() });
      setMessage({ text: `${discharging.full_name} discharged.`, kind: 'success', checkoutId: discharging.admission_id });
      setDischarging(null);
      reloadAll();
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : String(err), kind: 'error' });
      setDischarging(null);
    } finally {
      setBusy(false);
    }
  }

  const loading = wards.loading || beds.loading || admissions.loading;
  const error = wards.error ?? beds.error ?? admissions.error;

  return (
    <>
      <PageHeader
        title="Admissions & beds"
        subtitle={prefillNric ? `Choose an available bed for ${prefillNric}` : 'Admit patients to available beds and discharge them'}
        actions={<Button onClick={reloadAll}>Refresh</Button>}
      />
      <Stack>
        <Toolbar>
          <Field label="Ward">
            <select value={wardFilter} onChange={(e) => setWardFilter(e.target.value)}>
              <option value="">All wards</option>
              {(wards.data ?? []).map((w) => (
                <option key={w.ward_id} value={w.ward_id}>Ward {w.ward_id} ({w.ward_class})</option>
              ))}
            </select>
          </Field>
          <Field label="Bed status">
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as OccupancyStatus | '')}>
              <option value="">All</option>
              {OCCUPANCY_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
        </Toolbar>

        {message && (
          <Notice message={message.text} kind={message.kind}>
            {message.checkoutId !== undefined && (
              <LinkButton size="sm" variant="primary" to={paths.checkout(message.checkoutId)}>
                Continue to billing checkout →
              </LinkButton>
            )}
          </Notice>
        )}

        {admitBed && (
          <AdmitForm
            key={admitBed.bed_id}
            bed={admitBed}
            ward={wards.data?.find((w) => w.ward_id === admitBed.ward_id)}
            initialNric={prefillNric}
            onAdmitted={(a) => {
              setAdmitBed(null);
              setMessage({ text: `Patient ${a.nric} admitted${a.bed_id !== null ? ` to bed ${a.bed_id}` : ''}.`, kind: 'success' });
              reloadAll();
            }}
            onCancel={() => setAdmitBed(null)}
          />
        )}

        <StatusMessage loading={loading} error={error}
          isEmpty={!loading && !error && (wards.data?.length ?? 0) === 0} emptyText="No wards set up yet." />
        {wards.data && beds.data && admissions.data && (
          <BedBoard
            wards={wards.data}
            beds={beds.data}
            activeAdmissions={admissions.data}
            wardFilter={wardFilter}
            statusFilter={statusFilter}
            onAdmit={(bed) => { setMessage(null); setAdmitBed(bed); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
            onDischarge={(a) => { setMessage(null); setDischarging(a); }}
          />
        )}
      </Stack>

      <ConfirmDialog
        open={discharging !== null}
        title="Discharge patient?"
        confirmLabel="Discharge"
        tone="danger"
        busy={busy}
        onConfirm={confirmDischarge}
        onCancel={() => setDischarging(null)}
      >
        {discharging && (
          <p>
            <strong>{discharging.full_name}</strong> ({discharging.nric}) will be checked out
            {discharging.bed_id !== null ? ` of bed ${discharging.bed_id}` : ''} now. The admission becomes
            Discharged and the bed becomes Available.
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}
