'use client';

import Link from 'next/link';
import { useState } from 'react';
import ReportTabs from '@/components/ReportTabs';
import Shell from '@/components/Shell';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { can, fmt, openFile } from '@/lib/api';
import { istToday, monthStart, qs } from '@/lib/reports';

const TYPES: [string, string][] = [
  ['', 'All'], ['shipment', 'AWB'], ['invoice', 'Invoice'], ['receipt', 'Receipt'], ['note', 'Credit/Debit note'], ['pickup', 'Pickup'],
  ['purchase_bill', 'Purchase bill'], ['vendor_payment', 'Vendor payment'], ['bag', 'Bag'], ['manifest', 'Manifest'],
];
const LINK: Record<string, string> = { shipment: '/shipments/', invoice: '/invoices/' };

export default function Deleted() {
  const [f, setF] = useState({ from: monthStart(), to: istToday(), entity: '' });
  const query = qs(f);
  const r = useApi<{ rows: any[] }>(`/reports/deleted-records?${query}`);
  const act = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const rows = r.data?.rows ?? [];

  return (
    <Shell title="Cancelled / deleted">
      <h1>Reports</h1>
      <ReportTabs />
      <Card className="row">
        <Label>From<Input type="date" value={f.from} onChange={set('from')} /></Label>
        <Label>To<Input type="date" value={f.to} onChange={set('to')} /></Label>
        <Label>Type<NativeSelect value={f.entity} onChange={set('entity')}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Label>
        <div className="spacer" />
        {can('reports:export') && <Button onClick={() => act.run(() => openFile(`/reports/deleted-records.csv?${query}`, `cancelled-${f.from}-${f.to}.csv`))}>Export CSV</Button>}
      </Card>
      <ErrorBox error={r.error || act.error} />
      <Card>
        <div className="muted" style={{ marginBottom: 8 }}>{r.loading ? 'Loading…' : `${rows.length} ${rows.length === 1 ? "record" : "records"} cancelled, deleted or taken out`}</div>
        <Table>
          <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Type</TableHead><TableHead>Number</TableHead><TableHead>Customer</TableHead><TableHead>What</TableHead><TableHead>Reason</TableHead><TableHead>By</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.map((x, i) => (
              <TableRow key={i}>
                <TableCell>{fmt.dateTime(x.at)}</TableCell>
                <TableCell>{x.type}</TableCell>
                <TableCell>{LINK[x.entity] && x.number ? <Link href={`${LINK[x.entity]}${encodeURIComponent(x.entity === 'shipment' ? x.number : x.entityId)}`}>{x.number}</Link> : x.number || '–'}</TableCell>
                <TableCell>{x.customer || '–'}</TableCell>
                <TableCell>{x.action}</TableCell>
                <TableCell>{x.reason || <span className="muted">–</span>}</TableCell>
                <TableCell>{x.by || '–'}</TableCell>
              </TableRow>
            ))}
            {!rows.length && !r.loading && <TableRow><TableCell colSpan={7} className="muted">Nothing cancelled in this period.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
