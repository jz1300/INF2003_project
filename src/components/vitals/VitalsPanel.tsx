import VitalsChart, { type VitalsPoint } from './VitalsChart';
import styles from './VitalsPanel.module.css';

interface VitalsPanelProps {
  /** Raw readings, or hourly averages mapped to { timestamp: hour, ...averages }. */
  readings: VitalsPoint[];
  /** Shown over each empty chart. */
  emptyText?: string;
  /** Break the lines across gaps longer than this (ms); see VitalsChart. */
  maxGapMs?: number;
}

/** The four vitals from the proposal, one chart each (small multiples, never a dual axis). */
export default function VitalsPanel({ readings, emptyText, maxGapMs }: VitalsPanelProps) {
  const shared = { readings, emptyText, maxGapMs };
  return (
    <div className={styles.grid}>
      <VitalsChart title="Heart rate (bpm)" vitals={['heart_rate']} {...shared} />
      <VitalsChart title="SpO₂ (%)" vitals={['spo2']} {...shared} />
      <VitalsChart title="Blood pressure (mmHg)" vitals={['bp_systolic', 'bp_diastolic']} {...shared} />
      <VitalsChart title="Temperature (°C)" vitals={['temperature']} {...shared} />
    </div>
  );
}
