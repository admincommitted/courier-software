'use client';

import Link from 'next/link';
import { useState } from 'react';
import ReportTabs from '@/components/ReportTabs';
import Shell from '@/components/Shell';
import { Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { can, fmt, openFile } from '@/lib/api';
import { istToday, monthStart, qs } from '@/lib/reports';

/** AWBs the vendor has not billed us for yet, by vendor. */
export default function PurchaseUnbilled() {
  const [f, setF] = useState({ from: monthStart(), to: istToday(), vendorId: '' });
  const query = qs(f);
  const r = useApi<{ vendors: any[]; rows: any[]; total: any }>(`/reports/purchase-unbilled?${query}`);
  const act = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const rows = (r.data?.rows ?? []).filter((x) => !f.vendorId || x.vendorId === f.vendorId);

  return (
    <Shell title="Purchase unbilled">
      <h1>Reports</h1>
      <ReportTabs />
      <Card className="row">
        <Label>From<Input type="date" value={f.from} onChange={set('from')} /></Label>
        <Label>To<Input type="date" value={f.to} onChange={set('to')} /></Label>
        <div className="spacer" />
        {can('reports:export') && <Button onClick={() => act.run(() => openFile(`/reports/purchase-unbilled.csv?${query}`, `purchase-unbilled-${f.from}-${f.to}.csv`))}>Export CSV</Button>}
      </Card>
      <ErrorBox error={r.error || act.error} />
      <Card>
        <h2>By vendor</h2>
        <Table>
          <TableHeader><TableRow><TableHead>Vendor</TableHead><TableHead className="r">AWBs</TableHead><TableHead className="r">Weight</TableHead><TableHead className="r">Expected cost</TableHead><TableHead className="r">No cost</TableHead><TableHead>Oldest</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {(r.data?.vendors ?? []).map((v) => (
              <TableRow key={v.vendorId}>
                <TableCell>{v.vendor} · {v.name}</TableCell><TableCell className="r">{v.awbs}</TableCell><TableCell className="r">{Number(v.weight)} kg</TableCell><TableCell className="r">{fmt.money(v.expected)}</TableCell>
                <TableCell className="r">{v.noCost || '–'}</TableCell><TableCell>{fmt.date(v.oldest)}</TableCell>
                <TableCell><Button variant="link" onClick={() => setF({ ...f, vendorId: f.vendorId === v.vendorId ? '' : v.vendorId })}>{f.vendorId === v.vendorId ? 'Show all' : 'Show AWBs'}</Button></TableCell>
              </TableRow>
            ))}
            {r.data && <TableRow className="b"><TableCell>Total</TableCell><TableCell className="r">{r.data.total.awbs}</TableCell><TableCell /><TableCell className="r">{fmt.money(r.data.total.expected)}</TableCell><TableCell colSpan={3} /></TableRow>}
          </TableBody>
        </Table>
      </Card>
      <Card>
        <h2>AWBs not billed by the vendor</h2>
        <Table>
          <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Forwarding no.</TableHead><TableHead>Date</TableHead><TableHead>Customer</TableHead><TableHead>Service</TableHead><TableHead>Vendor</TableHead><TableHead>Dest</TableHead><TableHead className="r">Chg wt</TableHead><TableHead className="r">Expected cost</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.slice(0, 500).map((x) => (
              <TableRow key={x.id}>
                <TableCell><Link href={`/shipments/${x.awbNo}`}>{x.awbNo}</Link></TableCell><TableCell>{x.forwardingNo ?? '–'}</TableCell><TableCell>{fmt.date(x.bookingDate)}</TableCell>
                <TableCell>{x.customer}</TableCell><TableCell>{x.service}</TableCell><TableCell>{x.vendor}</TableCell><TableCell>{x.dest}</TableCell><TableCell className="r">{Number(x.weight)}</TableCell><TableCell className="r">{x.expected ? fmt.money(x.expected) : '–'}</TableCell>
              </TableRow>
            ))}
            {rows.length > 500 && <TableRow><TableCell colSpan={9} className="muted">Showing 500 of {rows.length}. Export CSV for all.</TableCell></TableRow>}
            {!rows.length && !r.loading && <TableRow><TableCell colSpan={9} className="muted">Every AWB in this period is billed by its vendor.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
