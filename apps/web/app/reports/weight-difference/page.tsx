'use client';

import Link from 'next/link';
import { useState } from 'react';
import ReportTabs from '@/components/ReportTabs';
import Shell from '@/components/Shell';
import { Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { can, fmt, openFile } from '@/lib/api';
import { istToday, monthStart, qs } from '@/lib/reports';

/** AWBs where the vendor charged a different weight than we did. */
export default function WeightDifference() {
  const [f, setF] = useState({ from: monthStart(), to: istToday(), minDiff: '0.01' });
  const query = qs(f);
  const r = useApi<{ rows: any[]; total: any }>(`/reports/weight-difference?${query}`);
  const act = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const rows = r.data?.rows ?? [];
  const t = r.data?.total;

  return (
    <Shell title="Weight difference">
      <h1>Reports</h1>
      <ReportTabs />
      <Card className="row">
        <Label>From<Input type="date" value={f.from} onChange={set('from')} /></Label>
        <Label>To<Input type="date" value={f.to} onChange={set('to')} /></Label>
        <Label>Min. difference (kg)<Input type="number" min={0} step="0.01" value={f.minDiff} onChange={set('minDiff')} style={{ width: 90 }} /></Label>
        <div className="spacer" />
        {can('reports:export') && <Button onClick={() => act.run(() => openFile(`/reports/weight-difference.csv?${query}`, `weight-difference-${f.from}-${f.to}.csv`))}>Export CSV</Button>}
      </Card>
      <ErrorBox error={r.error || act.error} />
      {t && (
        <div className="grid4" style={{ marginBottom: 16 }}>
          <Card className="kpi"><span className="muted">AWBs</span><b>{t.awbs}</b></Card>
          <Card className="kpi"><span className="muted">Vendor heavier</span><b className={t.heavier ? 'neg' : ''}>{t.heavier}</b></Card>
          <Card className="kpi"><span className="muted">Vendor lighter</span><b>{t.lighter}</b></Card>
          <Card className="kpi"><span className="muted">Extra kg billed</span><b>{Number(t.extraKg)} kg</b></Card>
        </div>
      )}
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Date</TableHead><TableHead>Customer</TableHead><TableHead>Service</TableHead><TableHead>Vendor</TableHead><TableHead>Dest</TableHead><TableHead className="r">Our chg wt</TableHead><TableHead className="r">Scale wt</TableHead><TableHead className="r">Vendor wt</TableHead><TableHead className="r">Difference</TableHead><TableHead>Vendor bill</TableHead><TableHead>Invoiced</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.map((x) => (
              <TableRow key={x.id}>
                <TableCell><Link href={`/shipments/${x.awbNo}`}>{x.awbNo}</Link></TableCell>
                <TableCell>{fmt.date(x.bookingDate)}</TableCell><TableCell>{x.customer}</TableCell><TableCell>{x.service}</TableCell><TableCell>{x.vendor}</TableCell><TableCell>{x.dest}</TableCell>
                <TableCell className="r">{Number(x.ourWeight)}</TableCell><TableCell className="r">{x.scaleWeight ? Number(x.scaleWeight) : '–'}</TableCell><TableCell className="r">{Number(x.vendorWeight)}</TableCell>
                <TableCell className={`r ${Number(x.diff) > 0 ? 'neg' : ''}`}>{Number(x.diff) > 0 ? '+' : ''}{Number(x.diff)} kg</TableCell>
                <TableCell>{x.billNo ?? '–'}</TableCell><TableCell>{x.invoiced ? 'Yes' : 'No'}</TableCell>
              </TableRow>
            ))}
            {!rows.length && !r.loading && <TableRow><TableCell colSpan={12} className="muted">No weight difference in this period.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
