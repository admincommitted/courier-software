'use client';

import Link from 'next/link';
import { useState } from 'react';
import ReportTabs from '@/components/ReportTabs';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { can, fmt, openFile } from '@/lib/api';
import { istToday, monthStart, qs } from '@/lib/reports';

const AMTS = ['taxableAmount', 'cgst', 'sgst', 'igst', 'total'] as const;

export default function Sales() {
  const [f, setF] = useState({ from: monthStart(), to: istToday(), customerId: '' });
  const query = qs(f);
  const r = useApi<any>(`/reports/sales?${query}`);
  const customers = useApi<{ items: any[] }>('/customers?pageSize=500');
  const act = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const d = r.data;
  const totalRow = (label: string, t: any, cls = '') => (
    <TableRow className={cls}><TableCell colSpan={4}>{label}</TableCell>{AMTS.map((k) => <TableCell key={k} className="r">{fmt.money(t[k])}</TableCell>)}</TableRow>
  );
  return (
    <Shell title="Sales register">
      <h1>Reports</h1>
      <ReportTabs />
      <Card className="row">
        <Label>From<Input type="date" value={f.from} onChange={set('from')} /></Label>
        <Label>To<Input type="date" value={f.to} onChange={set('to')} /></Label>
        <Label>Customer<NativeSelect value={f.customerId} onChange={set('customerId')}><option value="">All</option>{customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>
        <div className="spacer" />
        {can('reports:export') && <Button onClick={() => act.run(() => openFile(`/reports/sales.csv?${query}`, `sales-register-${f.from}-${f.to}.csv`))}>Export CSV (for GST)</Button>}
      </Card>
      <ErrorBox error={r.error || act.error} />
      {d && (
        <>
          <div className="grid4" style={{ marginBottom: 16 }}>
            <Card className="kpi"><span className="muted">Invoiced (taxable)</span><b>₹ {fmt.money(d.totals.invoices.taxableAmount)}</b></Card>
            <Card className="kpi"><span className="muted">Credit notes</span><b className={Number(d.totals.creditNotes.taxableAmount) ? 'neg' : ''}>₹ {fmt.money(d.totals.creditNotes.taxableAmount)}</b></Card>
            <Card className="kpi"><span className="muted">Net taxable</span><b>₹ {fmt.money(d.totals.net.taxableAmount)}</b></Card>
            <Card className="kpi"><span className="muted">Net GST</span><b>₹ {fmt.money(Number(d.totals.net.cgst) + Number(d.totals.net.sgst) + Number(d.totals.net.igst))}</b></Card>
          </div>
          <Card>
            <Table>
              <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Number</TableHead><TableHead>Customer</TableHead><TableHead>GSTIN</TableHead><TableHead className="r">Taxable</TableHead><TableHead className="r">CGST</TableHead><TableHead className="r">SGST</TableHead><TableHead className="r">IGST</TableHead><TableHead className="r">Total</TableHead></TableRow></TableHeader>
              <TableBody>
                {d.invoices.map((i: any) => (
                  <TableRow key={i.id}><TableCell>{fmt.date(i.invoiceDate)}</TableCell><TableCell><Link href={`/invoices/${i.id}`}>{i.invoiceNo}</Link></TableCell><TableCell>{i.customer.code} · {i.customer.name}</TableCell><TableCell>{i.customer.gstin}</TableCell>{AMTS.map((k) => <TableCell key={k} className="r">{fmt.money(i[k])}</TableCell>)}</TableRow>
                ))}
                {d.notes.map((n: any) => (
                  <TableRow key={n.id}>
                    <TableCell>{fmt.date(n.noteDate)}</TableCell><TableCell>{n.noteNo} <Badge value="">{n.kind === 'CREDIT' ? 'CREDIT NOTE' : 'DEBIT NOTE'}</Badge></TableCell><TableCell>{n.customer.code} · {n.customer.name}</TableCell><TableCell>{n.customer.gstin}</TableCell>
                    {AMTS.map((k) => <TableCell key={k} className={`r ${n.kind === 'CREDIT' ? 'neg' : ''}`}>{n.kind === 'CREDIT' ? '−' : ''}{fmt.money(n[k])}</TableCell>)}
                  </TableRow>
                ))}
                {!d.invoices.length && !d.notes.length && <TableRow><TableCell colSpan={9} className="muted">No invoices or notes in this period.</TableCell></TableRow>}
                {totalRow('Net (invoices + debit notes − credit notes)', d.totals.net, 'total')}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </Shell>
  );
}
