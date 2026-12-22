'use client';

import Link from 'next/link';
import { useState } from 'react';
import ReportTabs from '@/components/ReportTabs';
import Shell from '@/components/Shell';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { can, fmt, openFile } from '@/lib/api';
import { istToday, monthStart, qs } from '@/lib/reports';

const FROM: Record<string, string> = { BILL: 'Vendor bill', IMPORT: 'Import', MANUAL: 'Manual', RATE: 'Rate card', NONE: 'No cost' };

/** Profit of every AWB: sale (taxable) minus the actual vendor cost, or the rate card cost when the vendor has not billed yet. */
export default function AwbProfit() {
  const [f, setF] = useState({ from: monthStart(), to: istToday(), lossOnly: '' });
  const query = qs(f);
  const r = useApi<{ rows: any[]; total: any }>(`/reports/awb-profit?${query}`);
  const act = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const rows = r.data?.rows ?? [];
  const t = r.data?.total;

  return (
    <Shell title="AWB-wise profit">
      <h1>Reports</h1>
      <ReportTabs />
      <Card className="row">
        <Label>From<Input type="date" value={f.from} onChange={set('from')} /></Label>
        <Label>To<Input type="date" value={f.to} onChange={set('to')} /></Label>
        <Label>Show<NativeSelect value={f.lossOnly} onChange={set('lossOnly')}><option value="">All AWBs</option><option value="true">Loss only</option></NativeSelect></Label>
        <div className="spacer" />
        {can('reports:export') && <Button onClick={() => act.run(() => openFile(`/reports/awb-profit.csv?${query}`, `awb-profit-${f.from}-${f.to}.csv`))}>Export CSV</Button>}
      </Card>
      <ErrorBox error={r.error || act.error} />
      {t && (
        <div className="grid3" style={{ marginBottom: 16 }}>
          <Card className="kpi"><span className="muted">AWBs</span><b>{t.awbs}</b></Card>
          <Card className="kpi"><span className="muted">Sale</span><b>₹ {fmt.money(t.sale)}</b></Card>
          <Card className="kpi"><span className="muted">Cost</span><b>₹ {fmt.money(t.cost)}</b></Card>
          <Card className="kpi"><span className="muted">Profit</span><b className={Number(t.profit) < 0 ? 'neg' : ''}>₹ {fmt.money(t.profit)} ({t.marginPct}%)</b></Card>
          <Card className="kpi"><span className="muted">Loss AWBs</span><b className={t.loss ? 'neg' : ''}>{t.loss}</b></Card>
          <Card className="kpi"><span className="muted">Actual cost known</span><b>{t.actual} / {t.awbs}</b></Card>
        </div>
      )}
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Date</TableHead><TableHead>Customer</TableHead><TableHead>Service</TableHead><TableHead>Vendor</TableHead><TableHead>Dest</TableHead><TableHead className="r">Chg wt</TableHead><TableHead className="r">Vendor wt</TableHead><TableHead className="r">Sale</TableHead><TableHead className="r">Cost</TableHead><TableHead>Cost from</TableHead><TableHead className="r">Profit</TableHead><TableHead className="r">%</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.map((x) => (
              <TableRow key={x.id}>
                <TableCell><Link href={`/shipments/${x.awbNo}`}>{x.awbNo}</Link></TableCell>
                <TableCell>{fmt.date(x.bookingDate)}</TableCell><TableCell>{x.customer}</TableCell><TableCell>{x.service}</TableCell><TableCell>{x.vendor}</TableCell><TableCell>{x.dest}</TableCell>
                <TableCell className="r">{Number(x.weight)}</TableCell><TableCell className="r">{x.vendorWeight ? Number(x.vendorWeight) : '–'}</TableCell>
                <TableCell className="r">{fmt.money(x.sale)}</TableCell><TableCell className="r">{x.cost ? fmt.money(x.cost) : '–'}</TableCell><TableCell>{FROM[x.costFrom] ?? x.costFrom}</TableCell>
                <TableCell className={`r ${Number(x.profit) < 0 ? 'neg' : ''}`}>{x.profit !== null ? fmt.money(x.profit) : '–'}</TableCell><TableCell className="r">{x.marginPct ?? '–'}</TableCell>
              </TableRow>
            ))}
            {!rows.length && !r.loading && <TableRow><TableCell colSpan={13} className="muted">No AWBs in this period.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
