// Flows 2, 4 - prescriptions (the ERD's "Pharmacy"); the price is set per invoice at checkout[cite: 29]
import { useState, type FormEvent, type CSSProperties } from 'react'; // React state, form event type, and inline style types
import { Link } from 'react-router'; // Navigation link component for patient record routes[cite: 29]
import { hospitalApi } from '../api/hospitalApi'; // Shared typed API client for backend endpoints[cite: 30, 31]
import { useApi } from '../hooks/useApi'; // Hook that fetches data and tracks loading/error states[cite: 29]
import type { Doctor, Prescription } from '../types'; // TypeScript interfaces for doctors and prescriptions[cite: 29, 30]
import { paths } from '../routes'; // Route helper functions[cite: 29]
import SearchableTable from '../components/common/SearchableTable'; // Reusable searchable data table component[cite: 29]
import PageHeader from '../components/common/PageHeader'; // Top page title and subtitle banner[cite: 29]
import Panel from '../components/common/Panel'; // Card/panel container component[cite: 29]

// Shared input/select control styling matching the rounded slate inputs in the UI[cite: 41]
const fieldControlStyle: CSSProperties = {
  height: '42px',
  padding: '0 0.85rem',
  borderRadius: '8px',
  border: '1px solid #cbd5e1',
  backgroundColor: '#ffffff',
  color: '#0f172a',
  fontSize: '0.95rem',
  outline: 'none',
};

// Label wrapper styling for clean vertical alignment above each control[cite: 41]
const fieldLabelStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.35rem',
  fontSize: '0.875rem',
  fontWeight: 500,
  color: '#334155',
};

// Primary submit button styling aligned to the bottom edge of the form row[cite: 39, 41]
const submitButtonStyle: CSSProperties = {
  height: '42px',
  padding: '0 1.15rem',
  borderRadius: '8px',
  border: '1px solid #cbd5e1',
  backgroundColor: '#f8fafc',
  color: '#0f172a',
  fontSize: '0.95rem',
  fontWeight: 500,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};

export default function PharmacyPage() {
  // Counter used to trigger a fresh fetch of prescriptions after a new order is created
  const [reloadKey, setReloadKey] = useState(0);

  // Load prescriptions (re-runs whenever reloadKey increments), doctors, and patients
  const prescriptions = useApi(() => hospitalApi.listPrescriptions(), [reloadKey]);
  const doctors = useApi(() => hospitalApi.listDoctors(), []);
  const patients = useApi(() => hospitalApi.listPatients(), []);

  // Map doctor_id -> Doctor record so the table can display doctor_name instead of a raw ID[cite: 29]
  const doctorById = new Map<number, Doctor>((doctors.data ?? []).map((d) => [d.doctor_id, d]));

  // Form field state for ordering a new prescription
  const [nric, setNric] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [medication, setMedication] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Submits the new prescription to POST /api/prescriptions and refreshes the table
  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!nric || !doctorId || !medication.trim()) return;

    setSubmitting(true);
    setFormError(null);
    try {
      await hospitalApi.createPrescription({
        nric,
        doctor_id: Number(doctorId),
        medication: medication.trim(),
      });
      setMedication(''); // Clear medication input after successful creation
      setReloadKey((k) => k + 1); // Refresh prescriptions list from PostgreSQL
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create prescription');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Prescriptions"
        subtitle="Medication prescribed by doctors. Costs are entered when the patient is billed."
      />

      <Panel title="Order Prescription">
        <form
          onSubmit={handleSubmit}
          style={{
            display: 'flex',
            gap: '0.9rem',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
          }}
        >
          {/* Patient NRIC selector */}
          <label style={{ ...fieldLabelStyle, minWidth: '170px' }}>
            <span>Patient</span>
            <select
              value={nric}
              onChange={(e) => setNric(e.target.value)}
              style={fieldControlStyle}
              required
            >
              <option value="">Select patient...</option>
              {(patients.data ?? []).map((pt) => (
                <option key={pt.nric} value={pt.nric}>
                  {pt.nric}
                </option>
              ))}
            </select>
          </label>

          {/* Prescribing doctor selector */}
          <label style={{ ...fieldLabelStyle, minWidth: '190px' }}>
            <span>Prescribing Doctor</span>
            <select
              value={doctorId}
              onChange={(e) => setDoctorId(e.target.value)}
              style={fieldControlStyle}
              required
            >
              <option value="">Select doctor...</option>
              {(doctors.data ?? []).filter((doc) => doc.resigned_on === null).map((doc) => (
                <option key={doc.doctor_id} value={doc.doctor_id}>
                  {doc.doctor_name}
                </option>
              ))}
            </select>
          </label>

          {/* Medication name input */}
          <label style={{ ...fieldLabelStyle, flex: 1, minWidth: '240px' }}>
            <span>Medication</span>
            <input
              type="text"
              placeholder="e.g. Paracetamol 500mg"
              value={medication}
              onChange={(e) => setMedication(e.target.value)}
              style={fieldControlStyle}
              required
            />
          </label>

          {/* Submit button */}
          <button type="submit" disabled={submitting} style={submitButtonStyle}>
            {submitting ? 'Ordering...' : 'Order Prescription'}
          </button>
        </form>

        {formError && (
          <p style={{ color: '#dc2626', fontSize: '0.875rem', marginTop: '0.6rem', marginBottom: 0 }}>
            {formError}
          </p>
        )}
      </Panel>

      <Panel>
        <SearchableTable<Prescription>
          rows={prescriptions.data}
          loading={prescriptions.loading}
          error={prescriptions.error ?? doctors.error}
          rowKey={(p) => p.prescription_id}
          searchFields={['medication', 'nric', 'doctor_id']}
          searchLabel="Search medication, NRIC or doctor id"
          emptyText="No prescriptions."
          columns={[
            { header: 'ID', render: (p) => p.prescription_id },
            { header: 'Medication', render: (p) => p.medication },
            { header: 'Patient', render: (p) => <Link to={paths.patientRecord(p.nric)}>{p.nric}</Link> },
            { header: 'Prescribed by', render: (p) => doctorById.get(p.doctor_id)?.doctor_name ?? p.doctor_id },
          ]}
        />
      </Panel>
    </>
  );
}
