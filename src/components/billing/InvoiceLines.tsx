import type { InvoiceDetail } from '../../types';
import { formatMoney } from '../../lib/format';
import DataTable, { type Column } from '../common/DataTable';
import StatusMessage from '../common/StatusMessage';

interface Line {
  key: string;
  type: string;
  item: string;
  cost: number;
}

/** Every stored line of an issued invoice, from the three invoice line tables. */
export default function InvoiceLines({ invoice }: { invoice: InvoiceDetail }) {
  const rows: Line[] = [
    ...invoice.beds.map((b) => ({
      key: `bed-${b.bed_id}`, type: 'Ward / bed', item: `Bed ${b.bed_id}, ward ${b.ward_id} (class ${b.ward_class})`, cost: b.cost,
    })),
    ...invoice.operations.map((o) => ({
      key: `op-${o.operation_id}`, type: 'Operation', item: `${o.procedure_name}${o.operating_room ? ` (${o.operating_room})` : ''}`, cost: o.cost,
    })),
    ...invoice.prescriptions.map((p) => ({
      key: `rx-${p.prescription_id}`, type: 'Prescription', item: p.medication, cost: p.cost,
    })),
  ];
  const columns: Column<Line>[] = [
    { header: 'Type', render: (r) => r.type },
    { header: 'Item', render: (r) => r.item },
    { header: 'Cost', align: 'right', render: (r) => formatMoney(r.cost) },
  ];
  if (rows.length === 0) return <StatusMessage isEmpty emptyText="This invoice has no lines." />;
  return <DataTable rows={rows} columns={columns} rowKey={(r) => r.key} />;
}
