import type { TelemetryReading } from '../../types';
import VitalsChart from './VitalsChart';
import styles from './VitalsPanel.module.css';

interface VitalsPanelProps {
  readings: TelemetryReading[];
}

/** The four vitals from the proposal, one chart each (small multiples, never a dual axis). */
export default function VitalsPanel({ readings }: VitalsPanelProps) {
  return (
    <div className={styles.grid}>
      <VitalsChart title="Heart rate (bpm)" readings={readings} vitals={['heart_rate']} />
      <VitalsChart title="SpO₂ (%)" readings={readings} vitals={['spo2']} />
      <VitalsChart title="Blood pressure (mmHg)" readings={readings} vitals={['bp_systolic', 'bp_diastolic']} />
      <VitalsChart title="Temperature (°C)" readings={readings} vitals={['temperature']} />
    </div>
  );
}
