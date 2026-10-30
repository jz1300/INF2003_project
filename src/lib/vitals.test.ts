import { describe, expect, it } from 'vitest';
import { breachedVitals, isOutOfRange } from './vitals';
import type { TelemetryReading } from '../types';

const base: TelemetryReading = {
  _id: 'x', timestamp: '2026-10-27T00:00:00Z', metadata: { nric: 'S1234567D', bed_id: 1 },
  heart_rate: 80, spo2: 98, bp_systolic: 120, bp_diastolic: 80, temperature: 36.8,
};

describe('vitals thresholds', () => {
  it('passes a normal reading', () => {
    expect(breachedVitals(base)).toEqual([]);
  });
  it('flags low SpO2 and high temperature', () => {
    expect(breachedVitals({ ...base, spo2: 88, temperature: 39.1 })).toEqual(['spo2', 'temperature']);
  });
  it('treats the limit itself as in range', () => {
    expect(isOutOfRange('heart_rate', 120)).toBe(false);
    expect(isOutOfRange('heart_rate', 121)).toBe(true);
    expect(isOutOfRange('heart_rate', 49)).toBe(true);
  });
});
