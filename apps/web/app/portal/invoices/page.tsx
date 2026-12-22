'use client';

import { useState } from 'react';
import PortalShell from '@/components/PortalShell';
import { Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { fmt, openFile } from '@/lib/api';

export default function PortalInvoices() {
  const fyStart = (() => { const d = new Date(); const y = d.getMonth() < 3 ? d.getFullYear() - 1 : d.getFullYear(); return `${y}-04-01`; })();
  const [range, setRange] = useState({ from: fyStart, to: new Date().toISOString().slice(0, 10) });
  const inv = useApi<any[]>('/portal/invoices');
  const l = useApi<any>(`/portal/ledger?from=${range.from}&to=${range.to}`);
  const act = useAction();
  const due = inv.data?.reduce((s, i) => s + Number(i.outstanding), 0) ?? 0;
  return (
    <PortalShell title="Invoices & ledger">
      <h1>Invoices & ledger</h1>
      <ErrorBox error={inv.error || l.error || act.error} />
      <div className="grid4">
        <Card className="kpi"><span className="muted">Total due</span><b className={due > 0 ? 'neg' : ''}>₹ {fmt.money(due)}</b></Card>
        <Card className="kpi"><span className="muted">Invoices</span><b>{inv.data?.length ?? 0}</b></Card>
      </div>
      <Card>
        <h2>Invoices</h2>
        <Table>
          <TableHeader><TableRow><TableHead>Invoice</TableHead><TableHead>Date</TableHead><TableHead>Period</TableHead><TableHead className="r">AWBs</TableHead><TableHead className="r">Taxable</TableHead><TableHead className="r">Total</TableHead><TableHead className="r">Due</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {inv.data?.map((i) => (
              <TableRow key={i.id}>
                <TableCell>{i.invoiceNo}</TableCell><TableCell>{fmt.date(i.invoiceDate)}</TableCell><TableCell>{fmt.date(i.periodFrom)} – {fmt.date(i.periodTo)}</TableCell>
                <TableCell className="r">{i._count.shipments}</TableCell><TableCell className="r">{fmt.money(i.taxableAmount)}</TableCell><TableCell className="r">{fmt.money(i.total)}</TableCell>
                <TableCell className="r">{Number(i.outstanding) > 0 ? <b>{fmt.money(i.outstanding)}</b> : <Badge value="RECEIVED">PAID</Badge>}</TableCell>
                <TableCell><Button variant="link" onClick={() => act.run(() => openFile(`/portal/invoices/${i.id}/print`))}>View / print</Button></TableCell>
              </TableRow>
            ))}
            {inv.data && !inv.data.length && <TableRow><TableCell colSpan={8} className="muted">No invoices yet.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
      <Card>
        <div className="row" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Account statement</h2>
          <div className="spacer" />
          <Label>From<Input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Label>
          <Label>To<Input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Label>
        </div>
        {l.data && (
          <Table>
            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Type</TableHead><TableHead>Ref</TableHead><TableHead>Details</TableHead><TableHead className="r">Debit</TableHead><TableHead className="r">Credit</TableHead><TableHead className="r">Balance</TableHead></TableRow></TableHeader>
            <TableBody>
              <TableRow><TableCell>{fmt.date(range.from)}</TableCell><TableCell colSpan={5} className="muted">Opening balance</TableCell><TableCell className="r">{fmt.money(l.data.opening)}</TableCell></TableRow>
              {l.data.rows.map((r: any) => (
                <TableRow key={r.type + r.id}>
                  <TableCell>{fmt.date(r.date)}</TableCell><TableCell><Badge value={r.type} /></TableCell><TableCell>{r.ref}</TableCell><TableCell>{r.narration}</TableCell>
                  <TableCell className="r">{Number(r.debit) ? fmt.money(r.debit) : ''}</TableCell><TableCell className="r">{Number(r.credit) ? fmt.money(r.credit) : ''}</TableCell><TableCell className="r">{fmt.money(r.balance)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter><TableRow><TableCell colSpan={4}>Closing balance</TableCell><TableCell className="r">{fmt.money(l.data.totalDebit)}</TableCell><TableCell className="r">{fmt.money(l.data.totalCredit)}</TableCell><TableCell className="r">{fmt.money(l.data.closing)}</TableCell></TableRow></TableFooter>
          </Table>
        )}
      </Card>
    </PortalShell>
  );
}
