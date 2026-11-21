import { Link } from 'react-router';
import type { AdmissionWithPatient, Bed, OccupancyStatus, Ward } from '../../types';
import { formatDateTime } from '../../lib/format';
import { paths } from '../../routes';
import Button, { LinkButton } from '../common/Button';
import DataTable, { type Column } from '../common/DataTable';
import Panel from '../common/Panel';
import StatusBadge from '../common/StatusBadge';
import Stack from '../common/Stack';
import StatusMessage from '../common/StatusMessage';
import styles from './BedBoard.module.css';

interface BedBoardProps {
  wards: Ward[];
  beds: Bed[];
  /** Admissions with admission_status = 'Admitted'. */
  activeAdmissions: AdmissionWithPatient[];
  wardFilter: string;               // '' = all wards
  statusFilter: OccupancyStatus | '';
  onAdmit: (bed: Bed) => void;
  onDischarge: (admission: AdmissionWithPatient) => void;
}

/** Beds grouped by ward with their occupants (Flow 4: "Open bed board"). */
export default function BedBoard({
  wards, beds, activeAdmissions, wardFilter, statusFilter, onAdmit, onDischarge,
}: BedBoardProps) {
  // A bed can have more than one 'Admitted' row in the data, so keep a list per bed.
  const occupantsByBed = new Map<number, AdmissionWithPatient[]>();
  for (const a of activeAdmissions) {
    if (a.bed_id === null) continue;
    occupantsByBed.set(a.bed_id, [...(occupantsByBed.get(a.bed_id) ?? []), a]);
  }
  const shownWards = wards.filter((w) => !wardFilter || String(w.ward_id) === wardFilter);

  const columns: Column<Bed>[] = [
    { header: 'Bed', render: (b) => <strong>{b.bed_id}</strong> },
    {
      header: 'Status',
      render: (b) => {
        const n = occupantsByBed.get(b.bed_id)?.length ?? 0;
        return (
          <span className={styles.stack}>
            <StatusBadge status={b.occupancy_status} />
            {n > 1 && <StatusBadge status={`${n} admitted`} tone="bad" />}
          </span>
        );
      },
    },
    {
      header: 'Patient',
      render: (b) => {
        const occ = occupantsByBed.get(b.bed_id) ?? [];
        if (occ.length === 0) return '—';
        return (
          <ul className={styles.occupants}>
            {occ.map((a) => (
              <li key={a.admission_id}>
                <Link to={paths.patientRecord(a.nric)}>{a.full_name} ({a.nric})</Link>
                <span className={styles.since}> · since {formatDateTime(a.datetime_in)}</span>
              </li>
            ))}
          </ul>
        );
      },
    },
    {
      header: 'Action',
      align: 'right',
      render: (b) => {
        const occ = occupantsByBed.get(b.bed_id) ?? [];
        if (b.occupancy_status === 'Available' && occ.length === 0) {
          return <Button size="sm" variant="primary" onClick={() => onAdmit(b)}>Admit</Button>;
        }
        if (occ.length === 0) return null; // Maintenance, or Occupied with no admission on record
        return (
          <ul className={styles.occupants}>
            {occ.map((a) => (
              <li key={a.admission_id} className={styles.rowActions}>
                <LinkButton size="sm" variant="ghost" to={paths.vitalsForPatient(a.nric)}>Vitals</LinkButton>
                <Button size="sm" variant="danger" onClick={() => onDischarge(a)}
                  aria-label={`Discharge ${a.full_name}`}>Discharge</Button>
              </li>
            ))}
          </ul>
        );
      },
    },
  ];

  return (
    <Stack>
      {shownWards.map((ward) => {
        const inWard = beds.filter((b) => b.ward_id === ward.ward_id);
        const shown = inWard.filter((b) => !statusFilter || b.occupancy_status === statusFilter);
        const free = inWard.filter((b) => b.occupancy_status === 'Available').length;

        return (
          <Panel
            key={ward.ward_id}
            title={`Ward ${ward.ward_id} · class ${ward.ward_class}`}
            subtitle={`Floor ${ward.floor}, unit ${ward.unit} · ${inWard.length} beds (capacity ${ward.bed_capacity})`}
            actions={<StatusBadge status={`${free} of ${inWard.length} available`} tone={free > 0 ? 'good' : 'bad'} />}
          >
            {shown.length === 0
              ? <StatusMessage isEmpty emptyText="No beds match the filter." />
              : <DataTable rows={shown} columns={columns} rowKey={(b) => b.bed_id} />}
          </Panel>
        );
      })}
    </Stack>
  );
}
