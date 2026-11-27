import type { InvoiceDetail, VoidLineRequest } from '../../types';
import { formatMoney } from '../../lib/format';
import Button from '../common/Button';
import DataTable, { type Column } from '../common/DataTable';
import StatusMessage from '../common/StatusMessage';

export interface InvoiceLine extends VoidLineRequest {
  key: string;
  type: string;
  item: string;
  cost: number;
}

/** Every stored line of an issued invoice. Pass onVoid to show a Void button per line (HTA 2.7). */
export default function InvoiceLines({ invoice, onVoid }: { invoice: InvoiceDetail; onVoid?: (line: InvoiceLine) => void }) {
  const rows: InvoiceLine[] = [
    ...invoice.beds.map((b) => ({
      key: `bed-${b.bed_id}`, kind: 'bed' as const, id: b.bed_id, type: 'Ward / bed',
      item: `Bed ${b.bed_id}, ward ${b.ward_id} (class ${b.ward_class}${b.daily_rate !== undefined ? `, ${formatMoney(b.daily_rate)}/day` : ''})`,
      cost: b.cost,
    })),
    ...invoice.operations.map((o) => ({
      key: `op-${o.operation_id}`, kind: 'operation' as const, id: o.operation_id, type: 'Operation',
      item: `${o.procedure_name}${o.operating_room ? ` (${o.operating_room})` : ''}`, cost: o.cost,
    })),
    ...invoice.prescriptions.map((p) => ({
      key: `rx-${p.prescription_id}`, kind: 'prescription' as const, id: p.prescription_id, type: 'Prescription',
      item: p.medication, cost: p.cost,
    })),
  ];
  const columns: Column<InvoiceLine>[] = [
    { header: 'Type', render: (r) => r.type },
    { header: 'Item', render: (r) => r.item },
    { header: 'Cost', align: 'right', render: (r) => formatMoney(r.cost) },
  ];
  if (onVoid) {
    columns.push({
      header: '',
      align: 'right',
      render: (r) => <Button size="sm" variant="ghost" onClick={() => onVoid(r)}>Void</Button>,
    });
  }
  if (rows.length === 0) return <StatusMessage isEmpty emptyText="This invoice has no lines." />;
  return <DataTable rows={rows} columns={columns} rowKey={(r) => r.key} />;
}
