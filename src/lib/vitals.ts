/**
 * Clinical thresholds for flagging readings (Flow 4: "Reading breaches threshold?").
 * Values are typical adult early-warning limits. Agree the final numbers with the
 * team and keep them identical to the backend's alert query.
 */
import type { TelemetryReading, VitalKey } from '../types';

export interface Range {
  min: number;
  max: number;
}

export const VITAL_THRESHOLDS: Record<VitalKey, Range> = {
  heart_rate: { min: 50, max: 120 },     // bpm
  spo2: { min: 92, max: 100 },           // %
  bp_systolic: { min: 90, max: 180 },    // mmHg
  bp_diastolic: { min: 50, max: 110 },   // mmHg
  temperature: { min: 35.0, max: 38.0 }, // °C
};

export const VITAL_LABELS: Record<VitalKey, string> = {
  heart_rate: 'Heart rate (bpm)',
  spo2: 'SpO₂ (%)',
  bp_systolic: 'Systolic BP (mmHg)',
  bp_diastolic: 'Diastolic BP (mmHg)',
  temperature: 'Temperature (°C)',
};

export function isOutOfRange(vital: VitalKey, value: number): boolean {
  const { min, max } = VITAL_THRESHOLDS[vital];
  return value < min || value > max;
}

/** Which vitals in one reading breach their threshold. */
export function breachedVitals(reading: TelemetryReading): VitalKey[] {
  return (Object.keys(VITAL_THRESHOLDS) as VitalKey[]).filter((k) => isOutOfRange(k, reading[k]));
}

/** Time windows offered on the vitals monitor. */
export const TIME_WINDOWS = [
  { label: 'Last 1 hour', hours: 1 },
  { label: 'Last 6 hours', hours: 6 },
  { label: 'Last 24 hours', hours: 24 },
] as const;
