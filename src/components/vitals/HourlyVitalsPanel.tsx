// Hourly averages for one patient (HTA 3.4). They come from Telemetry_Hourly, so they are
// still here after the retention job has deleted the old raw readings.
import { useState } from 'react';
import { hospitalApi } from '../../api/hospitalApi';
import { useApi } from '../../hooks/useApi';
import { formatDateTime } from '../../lib/format';
import type { TelemetryHourly, VitalKey } from '../../types';
import DataTable, { type Column } from '../common/DataTable';
import Field from '../common/Field';
import Panel from '../common/Panel';
import Stack from '../common/Stack';
import StatusMessage from '../common/StatusMessage';
import VitalsPanel from './VitalsPanel';

const RANGES = [
  { label: 'Last 7 days', days: 7 },
  { label: 'Last 30 days', days: 30 },
  { label: 'All kept', days: 0 },
] as const;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const TABLE_ROWS = 12;

const show = (v: number | null | undefined) => (v === null || v === undefined ? '—' : String(v));
/** "avg (min–max)", or just "avg" when every reading in the hour was the same. */
function avgRange(h: TelemetryHourly, vital: VitalKey): string {
  const lo = h.min?.[vital];
  const hi = h.max?.[vital];
  return lo === hi ? show(h[vital]) : `${show(h[vital])} (${show(lo)}–${show(hi)})`;
}

const columns: Column<TelemetryHourly>[] = [
  { header: 'Hour', render: (h) => formatDateTime(h.hour) },
  { header: 'Readings', render: (h) => h.sample_count, align: 'right' },
  { header: 'Heart rate', render: (h) => avgRange(h, 'heart_rate'), align: 'right' },
  { header: 'SpO₂', render: (h) => avgRange(h, 'spo2'), align: 'right' },
  { header: 'Blood pressure', render: (h) => `${show(h.bp_systolic)} / ${show(h.bp_diastolic)}`, align: 'right' },
  { header: 'Temperature', render: (h) => avgRange(h, 'temperature'), align: 'right' },
];

interface HourlyVitalsPanelProps {
  nric: string;
}

export default function HourlyVitalsPanel({ nric }: HourlyVitalsPanelProps) {
  const [days, setDays] = useState<number>(0);
  const hourly = useApi(
    () => hospitalApi.getHourlyVitals(nric, days ? new Date(Date.now() - days * DAY_MS).toISOString() : undefined),
    [nric, days],
  );
  const rows = hourly.data ?? [];
  // The charts plot the hourly average at the start of each hour.
  const points = rows.map((h) => ({
    timestamp: h.hour,
    heart_rate: h.heart_rate,
    spo2: h.spo2,
    bp_systolic: h.bp_systolic,
    bp_diastolic: h.bp_diastolic,
    temperature: h.temperature,
  }));
  const latest = [...rows].reverse().slice(0, TABLE_ROWS);

  return (
    <Panel
      title="Hourly averages"
      subtitle="One point per hour. These are kept after old raw readings are deleted."
      actions={(
        <Field label="Range">
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {RANGES.map((r) => <option key={r.days} value={r.days}>{r.label}</option>)}
          </select>
        </Field>
      )}
    >
      <Stack>
        <StatusMessage loading={hourly.loading && rows.length === 0} error={hourly.error} />
        {/* Hours with no readings break the line rather than being drawn as a straight line across. */}
        <VitalsPanel readings={points} emptyText="No hourly averages in this range yet" maxGapMs={HOUR_MS * 1.5} />
        {latest.length > 0 && (
          <DataTable
            rows={latest}
            columns={columns}
            rowKey={(h) => h._id}
            caption={`Latest ${latest.length} of ${rows.length} hours: average (lowest–highest)`}
          />
        )}
      </Stack>
    </Panel>
  );
}
