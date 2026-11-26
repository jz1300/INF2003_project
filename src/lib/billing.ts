/**
 * Pure billing logic for Flow 5, matched to db/schema.sql:
 *
 *   invoices              one row per invoice (payment_status, amount_paid)
 *   invoicebeds           bed occupancy lines   → ward_charges
 *   invoiceoperations     operation lines       → procedure_charges
 *   invoiceprescriptions  prescription lines    → pharmacy_charges
 *
 * HTA 2.7: each line starts with its stored price (bed = days × the ward's daily_rate,
 * operations.cost, prescriptions.cost); staff can change any of them or void the line
 * before issuing. No React here, so it is unit-tested in billing.test.ts.
 */
import type {
  BillingPreview, InvoiceDetail, ISODateTime, Money, NewInvoiceRequest,
} from '../types';

/** Which invoice line table a line belongs to. */
export type LineKind = 'bed' | 'operation' | 'prescription';

export interface BillableLine {
  key: string;               // unique, e.g. 'operation-12'
  kind: LineKind;
  refId: number;             // bed_id / operation_id / prescription_id
  description: string;
  /** Cost to bill: starts as the stored price (null if none is stored), staff can change it. */
  cost: Money | null;
  /** Voided lines are left off the invoice. */
  voided: boolean;
}

export interface InvoiceTotals {
  ward_charges: Money;
  procedure_charges: Money;
  pharmacy_charges: Money;
  total_amount: Money;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Round to cents to avoid 0.1 + 0.2 = 0.30000000000000004. */
export function roundMoney(n: number): Money {
  return Math.round(n * 100) / 100;
}

/** Days charged for a stay: any part-day counts as a full day, minimum 1. */
export function billableDays(datetimeIn: ISODateTime, datetimeOut: ISODateTime): number {
  const ms = new Date(datetimeOut).getTime() - new Date(datetimeIn).getTime();
  if (!Number.isFinite(ms) || ms <= 0) return 1;
  return Math.max(1, Math.ceil(ms / DAY_MS));
}

/** Ward charge for a stay: days × the ward's daily_rate (null if the rate is unknown). */
export function bedCharge(days: number, dailyRate: Money | null): Money | null {
  return dailyRate === null ? null : roundMoney(days * dailyRate);
}

/**
 * Turn the API preview into one line per billable item, each with its stored price.
 * Only Completed operations are billable; Scheduled / In Progress / Cancelled are skipped.
 * The bed is skipped if an earlier invoice for this admission already billed it.
 * `now` is used for the stay length while the patient is still admitted.
 */
export function buildBillableLines(preview: BillingPreview, now: Date = new Date()): BillableLine[] {
  const lines: BillableLine[] = [];
  const { admission, ward } = preview;

  if (admission.bed_id !== null && admission.datetime_in !== null && !preview.bed_already_billed) {
    const end = admission.datetime_out ?? now.toISOString();
    const days = billableDays(admission.datetime_in, end);
    const wardText = ward ? `ward ${ward.ward_id} (class ${ward.ward_class})` : 'ward unknown';
    const rate = ward ? ward.daily_rate : null;
    lines.push({
      key: `bed-${admission.bed_id}`,
      kind: 'bed',
      refId: admission.bed_id,
      description: `Bed ${admission.bed_id}, ${wardText}: ${days} day(s)${admission.datetime_out ? '' : ' so far'}`
        + (rate !== null ? ` × $${rate.toFixed(2)}/day` : ''),
      cost: bedCharge(days, rate),
      voided: false,
    });
  }

  for (const op of preview.operations) {
    if (op.operation_status !== 'Completed') continue;
    lines.push({
      key: `operation-${op.operation_id}`,
      kind: 'operation',
      refId: op.operation_id,
      description: `${op.procedure_name}${op.operating_room ? ` (${op.operating_room})` : ''}`,
      cost: op.cost === null ? null : roundMoney(op.cost),
      voided: false,
    });
  }

  for (const rx of preview.prescriptions) {
    lines.push({
      key: `prescription-${rx.prescription_id}`,
      kind: 'prescription',
      refId: rx.prescription_id,
      description: rx.medication,
      cost: rx.cost === null ? null : roundMoney(rx.cost),
      voided: false,
    });
  }

  return lines;
}

/** Totals for the checkout screen. Voided lines and blank costs count as 0. */
export function computeTotals(lines: BillableLine[]): InvoiceTotals {
  const sum = (kind: LineKind) =>
    roundMoney(lines.filter((l) => l.kind === kind && !l.voided).reduce((acc, l) => acc + (l.cost ?? 0), 0));
  const ward_charges = sum('bed');
  const procedure_charges = sum('operation');
  const pharmacy_charges = sum('prescription');
  return {
    ward_charges,
    procedure_charges,
    pharmacy_charges,
    total_amount: roundMoney(ward_charges + procedure_charges + pharmacy_charges),
  };
}

/** Totals for an issued invoice, from its stored line rows. */
export function totalsFromDetail(detail: Pick<InvoiceDetail, 'beds' | 'operations' | 'prescriptions'>): InvoiceTotals {
  const sum = (rows: { cost: Money }[]) => roundMoney(rows.reduce((acc, r) => acc + r.cost, 0));
  const ward_charges = sum(detail.beds);
  const procedure_charges = sum(detail.operations);
  const pharmacy_charges = sum(detail.prescriptions);
  return {
    ward_charges,
    procedure_charges,
    pharmacy_charges,
    total_amount: roundMoney(ward_charges + procedure_charges + pharmacy_charges),
  };
}

/** Return a new array with one line's voided flag flipped. */
export function toggleVoid(lines: BillableLine[], key: string): BillableLine[] {
  return lines.map((l) => (l.key === key ? { ...l, voided: !l.voided } : l));
}

/** Return a new array with one line's cost set (null clears it). */
export function setCost(lines: BillableLine[], key: string, cost: Money | null): BillableLine[] {
  return lines.map((l) => (l.key === key ? { ...l, cost: cost === null ? null : roundMoney(cost) } : l));
}

/** Lines that will be billed but still have no cost. */
export function missingCosts(lines: BillableLine[]): BillableLine[] {
  return lines.filter((l) => !l.voided && l.cost === null);
}

/** Body for POST /invoices: every non-voided line, grouped by its line table. */
export function toInvoiceRequest(admissionId: number, lines: BillableLine[]): NewInvoiceRequest {
  const billed = lines.filter((l) => !l.voided);
  const cost = (l: BillableLine) => roundMoney(l.cost ?? 0);
  return {
    admission_id: admissionId,
    payment_status: 'Unpaid',
    beds: billed.filter((l) => l.kind === 'bed').map((l) => ({ bed_id: l.refId, cost: cost(l) })),
    operations: billed.filter((l) => l.kind === 'operation').map((l) => ({ operation_id: l.refId, cost: cost(l) })),
    prescriptions: billed.filter((l) => l.kind === 'prescription').map((l) => ({ prescription_id: l.refId, cost: cost(l) })),
  };
}
