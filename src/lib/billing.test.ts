import { describe, expect, it } from 'vitest';
import {
  billableDays, buildBillableLines, computeTotals, missingCosts, roundMoney, setCost, toggleVoid,
  toInvoiceRequest, totalsFromDetail,
} from './billing';
import type { BillingPreview } from '../types';

// Test fixture only: exercises the logic, never shipped to the UI.
const preview: BillingPreview = {
  admission: {
    admission_id: 1, nric: 'S1234567D', bed_id: 3, full_name: 'Test Patient', ward_id: 2,
    datetime_in: '2026-10-01T08:00:00Z', datetime_out: '2026-10-03T09:00:00Z',
    admission_status: 'Discharged',
    reported_condition: null, assessed_condition: null, urgency: null, nurse_id: null, assessed_at: null,
  },
  bed: { bed_id: 3, ward_id: 2, occupancy_status: 'Available' },
  ward: { ward_id: 2, floor: 3, unit: 4, ward_class: 'B1', bed_capacity: 6 },
  operations: [
    { operation_id: 7, nric: 'S1234567D', doctor_id: 1, procedure_name: 'Appendectomy', operating_room: 'OR-1', operation_status: 'Completed' },
    { operation_id: 8, nric: 'S1234567D', doctor_id: 1, procedure_name: 'Follow-up', operating_room: null, operation_status: 'In Progress' },
    { operation_id: 9, nric: 'S1234567D', doctor_id: 1, procedure_name: 'Cancelled op', operating_room: 'OR-2', operation_status: 'Cancelled' },
  ],
  prescriptions: [
    { prescription_id: 11, nric: 'S1234567D', doctor_id: 1, medication: 'Paracetamol' },
    { prescription_id: 12, nric: 'S1234567D', doctor_id: 1, medication: 'Amoxicillin' },
  ],
  existing_invoices: [],
  bed_already_billed: false,
};

describe('billableDays', () => {
  it('rounds any part-day up', () => {
    expect(billableDays('2026-10-01T08:00:00Z', '2026-10-03T09:00:00Z')).toBe(3);
  });
  it('charges exactly N days for an exact N-day stay', () => {
    expect(billableDays('2026-10-01T08:00:00Z', '2026-10-03T08:00:00Z')).toBe(2);
  });
  it('charges at least 1 day', () => {
    expect(billableDays('2026-10-01T08:00:00Z', '2026-10-01T09:00:00Z')).toBe(1);
    expect(billableDays('2026-10-01T08:00:00Z', '2026-10-01T07:00:00Z')).toBe(1);
  });
});

describe('buildBillableLines', () => {
  it('bills the bed, Completed operations only, and every prescription, all without a cost yet', () => {
    const lines = buildBillableLines(preview);
    expect(lines.map((l) => l.key)).toEqual(['bed-3', 'operation-7', 'prescription-11', 'prescription-12']);
    expect(lines.every((l) => l.cost === null)).toBe(true);
    expect(lines[0].description).toContain('3 day(s)');
  });
  it('skips the bed line when an earlier invoice already billed it', () => {
    expect(buildBillableLines({ ...preview, bed_already_billed: true }).some((l) => l.kind === 'bed')).toBe(false);
  });
  it('skips the bed line when the admission has no bed', () => {
    const noBed = { ...preview, admission: { ...preview.admission, bed_id: null } };
    expect(buildBillableLines(noBed).some((l) => l.kind === 'bed')).toBe(false);
  });
  it('counts the stay up to now while still admitted', () => {
    const open = { ...preview, admission: { ...preview.admission, datetime_out: null, admission_status: 'Admitted' as const } };
    const [bed] = buildBillableLines(open, new Date('2026-10-05T08:00:00Z'));
    expect(bed.description).toContain('4 day(s) so far');
  });
});

describe('costs and totals', () => {
  const priced = () => {
    let lines = buildBillableLines(preview);
    lines = setCost(lines, 'bed-3', 300);
    lines = setCost(lines, 'operation-7', 2500.5);
    lines = setCost(lines, 'prescription-11', 0.1);
    lines = setCost(lines, 'prescription-12', 0.2);
    return lines;
  };

  it('sums each line table into its charge and avoids float drift', () => {
    expect(computeTotals(priced())).toEqual({
      ward_charges: 300, procedure_charges: 2500.5, pharmacy_charges: 0.3, total_amount: 2800.8,
    });
  });
  it('treats a voided line as 0 and toggles back', () => {
    const voided = toggleVoid(priced(), 'operation-7');
    expect(computeTotals(voided).total_amount).toBe(300.3);
    expect(computeTotals(toggleVoid(voided, 'operation-7')).total_amount).toBe(2800.8);
  });
  it('reports billed lines that still need a cost, ignoring voided ones', () => {
    const lines = buildBillableLines(preview);
    expect(missingCosts(lines)).toHaveLength(4);
    expect(missingCosts(toggleVoid(setCost(lines, 'bed-3', 10), 'operation-7')).map((l) => l.key))
      .toEqual(['prescription-11', 'prescription-12']);
  });
  it('does not mutate the original lines', () => {
    const lines = buildBillableLines(preview);
    setCost(toggleVoid(lines, 'bed-3'), 'bed-3', 5);
    expect(lines[0]).toMatchObject({ voided: false, cost: null });
  });
  it('roundMoney rounds to cents', () => {
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
  });
});

describe('toInvoiceRequest', () => {
  it('groups non-voided lines by their line table', () => {
    const lines = toggleVoid(setCost(setCost(setCost(buildBillableLines(preview), 'bed-3', 300), 'operation-7', 2500), 'prescription-11', 12.5), 'prescription-12');
    expect(toInvoiceRequest(1, lines)).toEqual({
      admission_id: 1,
      payment_status: 'Unpaid',
      beds: [{ bed_id: 3, cost: 300 }],
      operations: [{ operation_id: 7, cost: 2500 }],
      prescriptions: [{ prescription_id: 11, cost: 12.5 }],
    });
  });
});

describe('totalsFromDetail', () => {
  it('sums stored invoice lines', () => {
    expect(totalsFromDetail({
      beds: [{ bed_id: 1, ward_id: 1, ward_class: 'A', cost: 100.1 }],
      operations: [{ operation_id: 1, procedure_name: 'X', operating_room: null, operation_status: 'Completed', cost: 200.2 }],
      prescriptions: [{ prescription_id: 1, medication: 'Y', cost: 0.1 }, { prescription_id: 2, medication: 'Z', cost: 0.2 }],
    })).toEqual({ ward_charges: 100.1, procedure_charges: 200.2, pharmacy_charges: 0.3, total_amount: 300.6 });
  });
});
