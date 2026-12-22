'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { can, fmt, openFile } from '@/lib/api';

const INVOICE_LINK = '/invoices/';

export default function Ledger() {
  const { id } = useParams<{ id: string }>();
  const fyStart = (() => { const d = new Date(); const y = d.getMonth() < 3 ? d.getFullYear() - 1 : d.getFullYear(); return `${y}-04-01`; })();
  const [range, setRange] = useState({ from: fyStart, to: new Date().toISOString().slice(0, 10) });
  const qs = `from=${range.from}&to=${range.to}`;
  const l = useApi<any>(`/accounts/customers/${id}/ledger?${qs}`);
  const o = useApi<any>(`/accounts/customers/${id}/outstanding`);
  const act = useAction();
  const open = o.data?.rows[0]?.invoices ?? [];
  return (
    <Shell title="Ledger">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Ledger · {l.data?.customer.code} {l.data?.customer.name}</h1>
        <div className="spacer" />
        <Label>From<Input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Label>
        <Label>To<Input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Label>
        {can('accounts:export') && <Button onClick={() => act.run(() => openFile(`/accounts/customers/${id}/ledger.csv?${qs}`, `ledger-${l.data?.customer.code ?? 'customer'}.csv`))}>Export CSV</Button>}
      </div>
      <ErrorBox error={l.error ?? act.error} />
      {l.data && (
        <Card>
          <Table>
            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Type</TableHead><TableHead>Ref</TableHead><TableHead>Narration</TableHead><TableHead className="r">Debit</TableHead><TableHead className="r">Credit</TableHead><TableHead className="r">Balance</TableHead></TableRow></TableHeader>
            <TableBody>
              <TableRow><TableCell>{fmt.date(range.from)}</TableCell><TableCell colSpan={5} className="muted">Opening balance</TableCell><TableCell className="r">{fmt.money(l.data.opening)}</TableCell></TableRow>
              {l.data.rows.map((r: any) => (
                <TableRow key={r.type + r.id}>
                  <TableCell>{fmt.date(r.date)}</TableCell><TableCell><Badge value={r.type} /></TableCell>
                  <TableCell>{r.type === 'INVOICE' ? <Link href={INVOICE_LINK + r.id}>{r.ref}</Link> : r.ref}</TableCell>
                  <TableCell>{r.narration}</TableCell>
                  <TableCell className="r">{Number(r.debit) ? fmt.money(r.debit) : ''}</TableCell>
                  <TableCell className="r">{Number(r.credit) ? fmt.money(r.credit) : ''}</TableCell>
                  <TableCell className="r">{fmt.money(r.balance)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter><TableRow><TableCell colSpan={4}>Closing balance</TableCell><TableCell className="r">{fmt.money(l.data.totalDebit)}</TableCell><TableCell className="r">{fmt.money(l.data.totalCredit)}</TableCell><TableCell className="r">{fmt.money(l.data.closing)}</TableCell></TableRow></TableFooter>
          </Table>
        </Card>
      )}
      <Card>
        <h2>Open invoices</h2>
        <Table>
          <TableHeader><TableRow><TableHead>Invoice</TableHead><TableHead>Date</TableHead><TableHead className="r">Total</TableHead><TableHead className="r">Received</TableHead><TableHead className="r">Notes</TableHead><TableHead className="r">Outstanding</TableHead></TableRow></TableHeader>
          <TableBody>
            {open.map((i: any) => <TableRow key={i.id}><TableCell><Link href={`/invoices/${i.id}`}>{i.invoiceNo}</Link></TableCell><TableCell>{fmt.date(i.invoiceDate)}</TableCell><TableCell className="r">{fmt.money(i.total)}</TableCell><TableCell className="r">{fmt.money(i.received)}</TableCell><TableCell className="r">{fmt.money(i.adjustments)}</TableCell><TableCell className="r"><b>{fmt.money(i.outstanding)}</b></TableCell></TableRow>)}
            {!open.length && <TableRow><TableCell colSpan={6} className="muted">No open invoices.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
