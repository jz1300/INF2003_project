/**
 * MongoDB documents.
 *
 * Telemetry_Collection   — time-series collection (timeField: `timestamp`,
 *                          metaField: `metadata`). Raw readings, kept short-term.
 * Telemetry_Hourly       — downsampled hourly averages (data lifecycle).
 * Clinical_Notes_Collection — flexible JSON notes (triage, clinical).
 *
 * `nric` and `bed_id` link back to PostgreSQL Patient and Bed.
 */
import type { ISODateTime, TriageUrgency } from './relational';

/** Shared tag on every reading — the time-series metaField. */
export interface TelemetryMeta {
  nric: string;
  bed_id: number;
}

/** The four vitals the system tracks. */
export interface VitalSigns {
  heart_rate: number;      // bpm
  spo2: number;            // %
  bp_systolic: number;     // mmHg
  bp_diastolic: number;    // mmHg
  temperature: number;     // °C
}

/** Telemetry_Collection document. */
export interface TelemetryReading extends VitalSigns {
  _id: string;
  timestamp: ISODateTime;
  metadata: TelemetryMeta;
}

/**
 * Downsampled hourly average of TelemetryReading (GET /api/vitals/:nric/hourly).
 * The VitalSigns fields are the averages for the hour. These stay after the raw
 * readings are deleted by the retention job (HTA 3.4).
 */
export interface TelemetryHourly extends VitalSigns {
  _id: string;             // `${nric}|${hour}`
  hour: ISODateTime;       // start of the hour bucket
  metadata: TelemetryMeta;
  sample_count: number;    // raw readings in the hour
  min: VitalSigns;         // lowest reading of each vital in the hour
  max: VitalSigns;         // highest reading of each vital in the hour
}

/** Keys the vitals chart can plot. */
export type VitalKey = keyof VitalSigns;

/* ---------- Clinical_Notes_Collection ---------- */

export type NoteAuthorRole = 'doctor' | 'nurse';

interface ClinicalNoteBase {
  _id: string;
  nric: string;
  author_role: NoteAuthorRole;
  author_id: number;       // doctor_id or nurse_id
  created_at: ISODateTime;
}

/** Written by the responding nurse at triage. */
export interface TriageNote extends ClinicalNoteBase {
  note_type: 'triage';
  content: {
    reported_condition: string;   // what the patient says
    assessed_condition: string;   // what the nurse observes
    urgency: TriageUrgency;
  };
}

/** Free-form note from a doctor or nurse; content shape is open. */
export interface GeneralClinicalNote extends ClinicalNoteBase {
  note_type: 'clinical';
  content: Record<string, unknown>;
}

/** Clinical_Notes_Collection document — narrow on `note_type`. */
export type ClinicalNote = TriageNote | GeneralClinicalNote;

/** Payload for creating a note (server sets `_id`, `created_at`). */
export type NewClinicalNote =
  | Omit<TriageNote, '_id' | 'created_at'>
  | Omit<GeneralClinicalNote, '_id' | 'created_at'>;
