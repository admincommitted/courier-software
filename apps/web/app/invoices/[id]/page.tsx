'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import Shell from '@/components/Shell';
import EInvoicePanel from '@/components/EInvoicePanel';
import { Badge, Button, Card, ErrorBox, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt, openFile } from '@/lib/api';

export default function InvoicePage() {
  const { id } = useParams<{ id: string }>();
  const { data: inv, error, setData, reload } = useApi<any>(`/invoices/${id}`);
  const act = useAction();
  const layouts = useApi<any[]>('/custom-invoices');
  const [layout, setLayout] = useState('');
  if (!inv) return <Shell><ErrorBox error={error} /></Shell>;
  return (
    <Shell title={inv.invoiceNo}>
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Invoice {inv.invoiceNo}</h1>
        <Badge value={inv.status} />
        {inv.status !== 'CANCELLED' && <span className={inv.locked ? 'lock-tag' : 'lock-tag open'}>{inv.locked ? 'Locked' : 'Open'}</span>}
        <div className="spacer" />
        {inv.status !== 'CANCELLED' && !inv.locked && can('invoice:update') && (
          <Button disabled={act.busy} onClick={() => void act.run(async () => setData(await api(`/invoices/${inv.id}/lock`, { body: {} })))}>Lock</Button>
        )}
        {inv.status !== 'CANCELLED' && inv.locked && can('invoice:unlock') && (
          <Button disabled={act.busy} onClick={() => {
            const reason = window.prompt('Reason for unlocking? Its AWBs can then be edited by users with AWB unlock rights.');
            if (reason) void act.run(async () => setData(await api(`/invoices/${inv.id}/unlock`, { body: { reason } })));
          }}>Unlock</Button>
        )}
        <NativeSelect value={layout} onChange={(e) => setLayout(e.target.value)} title="Print layout (Billing > Custom invoice)" style={{ width: 'auto' }}>
          <option value="">Customer layout</option>
          <option value="BUILTIN">Built-in layout</option>
          {(layouts.data ?? []).filter((l) => l.active).map((l) => <option key={l.code} value={l.code}>{l.code} · {l.name}</option>)}
        </NativeSelect>
        <Button onClick={() => act.run(() => openFile(`/invoices/${inv.id}/print${layout ? `?layout=${layout}` : ''}`))}>Print / PDF</Button>
        {can('invoice:unlock') && inv.status !== 'CANCELLED' && (
          <Button variant="danger" disabled={act.busy} onClick={() => {
            const reason = window.prompt('Reason for cancelling this invoice? Its AWBs become unbilled again.');
            if (reason) void act.run(async () => setData(await api(`/invoices/${inv.id}/cancel`, { body: { reason } })));
          }}>Cancel invoice</Button>
        )}
      </div>
      <ErrorBox error={act.error} />
      <EInvoicePanel kind="invoice" id={inv.id} key={inv.status} onChange={() => void reload()} />
      <Card className="inv-head">
        <section>
          <div className="inv-label">Bill to</div>
          <div className="inv-name">{inv.customer.name}</div>
          <div className="muted">Code {inv.customer.code}</div>
          {(inv.customer.city || inv.customer.state) && <div>{[inv.customer.city, inv.customer.state].filter(Boolean).join(', ')}</div>}
          <div>GSTIN <span className="mono">{inv.customer.gstin || '–'}</span></div>
        </section>
        <section>
          <div className="inv-label">Invoice details</div>
          <dl className="inv-dl">
            <dt>Invoice no.</dt><dd className="mono">{inv.invoiceNo}</dd>
            <dt>Invoice date</dt><dd>{fmt.date(inv.invoiceDate)}</dd>
            <dt>Billing period</dt><dd>{fmt.date(inv.periodFrom)} – {fmt.date(inv.periodTo)}</dd>
            <dt>Billed by</dt><dd>{inv.company.name}</dd>
            <dt>AWBs</dt><dd>{inv.shipments.length}</dd>
          </dl>
        </section>
        <section className="inv-sum">
          <div className="inv-label">Amount</div>
          <dl className="inv-dl num">
            <dt>Freight</dt><dd>{fmt.money(inv.freight)}</dd>
            <dt>Fuel surcharge</dt><dd>{fmt.money(inv.fuelSurcharge)}</dd>
            <dt>Other charges</dt><dd>{fmt.money(inv.otherCharges)}</dd>
            <dt className="sub">Taxable value</dt><dd className="sub">{fmt.money(inv.taxableAmount)}</dd>
            {Number(inv.igst) > 0 ? (
              <><dt>IGST @ {Number(inv.gstRate)}%</dt><dd>{fmt.money(inv.igst)}</dd></>
            ) : (
              <><dt>CGST @ {Number(inv.gstRate) / 2}%</dt><dd>{fmt.money(inv.cgst)}</dd><dt>SGST @ {Number(inv.gstRate) / 2}%</dt><dd>{fmt.money(inv.sgst)}</dd></>
            )}
          </dl>
          <div className="inv-total"><span>Total</span><span>₹ {fmt.money(inv.total)}</span></div>
        </section>
      </Card>
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Date</TableHead><TableHead>Service</TableHead><TableHead>Dest.</TableHead><TableHead className="r">Chg Wt</TableHead><TableHead className="r">Freight</TableHead><TableHead className="r">FSC</TableHead><TableHead className="r">Other</TableHead><TableHead className="r">Taxable</TableHead></TableRow></TableHeader>
          <TableBody>{inv.shipments.map((s: any) => <TableRow key={s.id}><TableCell><Link href={`/shipments/${s.awbNo}`}>{s.awbNo}</Link></TableCell><TableCell>{fmt.date(s.bookingDate)}</TableCell><TableCell>{s.service.code}</TableCell><TableCell>{s.destCity} {s.destCountry}</TableCell><TableCell className="r">{Number(s.chargeableWeight)}</TableCell><TableCell className="r">{fmt.money(s.freight)}</TableCell><TableCell className="r">{fmt.money(s.fuelSurcharge)}</TableCell><TableCell className="r">{fmt.money(s.otherCharges)}</TableCell><TableCell className="r">{fmt.money(s.taxableAmount)}</TableCell></TableRow>)}</TableBody>
        </Table>
        {inv.status === 'CANCELLED' && <p className="muted">Cancelled invoices keep their number; their AWBs were released for re-billing.</p>}
      </Card>
    </Shell>
  );
}
