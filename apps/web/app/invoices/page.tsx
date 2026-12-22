'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

export default function Invoices() {
  const router = useRouter();
  const list = useApi<any[]>('/invoices');
  const customers = useApi<{ items: any[] }>('/customers?pageSize=500');
  const companies = useApi<any[]>(can('companies:view') ? '/companies' : null);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
  const [f, setF] = useState({ customerId: '', from: monthStart, to: new Date().toISOString().slice(0, 10), seriesId: '' });
  const [preview, setPreview] = useState<any>(null);
  const act = useAction();
  const lockAct = useAction();
  const [lockMsg, setLockMsg] = useState('');
  async function lockAll() {
    if (!window.confirm('Lock every open invoice? Their AWBs can then only be edited after unlocking the invoice.')) return;
    const r = await lockAct.run(() => api<{ locked: number }>('/invoices/lock-all', { body: {} }));
    if (r) { setLockMsg(`${r.locked} invoice(s) locked`); void list.reload(); }
  }
  const customer = customers.data?.items.find((c) => c.id === f.customerId);
  const series = companies.data?.find((c) => c.id === customer?.billingCompanyId)?.series ?? [];

  async function doPreview(e: FormEvent) {
    e.preventDefault();
    const r = await act.run(() => api('/invoices/preview', { body: { customerId: f.customerId, from: f.from, to: f.to } }));
    if (r) {
      setPreview(r);
      if (!f.seriesId && series[0]) setF({ ...f, seriesId: series[0].id });
    }
  }

  async function create() {
    const r = await act.run(() => api('/invoices', { body: f }));
    if (r) router.push(`/invoices/${r.id}`);
  }

  return (
    <Shell title="Invoices">
      <h1>Invoices</h1>
      {can('invoice:create') && (
        <Card>
          <h2>New invoice</h2>
          <form className="row" onSubmit={doPreview}>
            <Label>Customer<NativeSelect value={f.customerId} onChange={(e) => { setF({ ...f, customerId: e.target.value, seriesId: '' }); setPreview(null); }} required><option value="">Select…</option>{customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>
            <Label>From<Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} required /></Label>
            <Label>To<Input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} required /></Label>
            <Button type="submit" disabled={act.busy}>Show unbilled AWBs</Button>
          </form>
          <ErrorBox error={act.error} />
          {preview && (
            <div style={{ marginTop: 12 }}>
              <p>{preview.shipments.length} unbilled AWBs · billing from <b>{preview.company.name}</b> ({preview.company.state}) to {preview.customer.name} ({preview.customer.state ?? 'state not set'})</p>
              <Table>
                <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Date</TableHead><TableHead>Service</TableHead><TableHead>Dest.</TableHead><TableHead className="r">Chg Wt</TableHead><TableHead className="r">Freight</TableHead><TableHead className="r">FSC</TableHead><TableHead className="r">Other</TableHead><TableHead className="r">Taxable</TableHead></TableRow></TableHeader>
                <TableBody>{preview.shipments.map((s: any) => <TableRow key={s.id}><TableCell>{s.awbNo}</TableCell><TableCell>{fmt.date(s.bookingDate)}</TableCell><TableCell>{s.service.code}</TableCell><TableCell>{s.destCountry}</TableCell><TableCell className="r">{Number(s.chargeableWeight)}</TableCell><TableCell className="r">{fmt.money(s.freight)}</TableCell><TableCell className="r">{fmt.money(s.fuelSurcharge)}</TableCell><TableCell className="r">{fmt.money(s.otherCharges)}</TableCell><TableCell className="r">{fmt.money(s.taxableAmount)}</TableCell></TableRow>)}</TableBody>
              </Table>
              <div className="row" style={{ marginTop: 12 }}>
                <span>Taxable ₹ {fmt.money(preview.taxableAmount)} · {Number(preview.igst) > 0 ? `IGST ₹ ${fmt.money(preview.igst)}` : `CGST ₹ ${fmt.money(preview.cgst)} + SGST ₹ ${fmt.money(preview.sgst)}`} · <b>Total ₹ {fmt.money(preview.total)}</b></span>
                <div className="spacer" />
                <Label>Invoice series<NativeSelect value={f.seriesId} onChange={(e) => setF({ ...f, seriesId: e.target.value })}>{series.map((s: any) => <option key={s.id} value={s.id}>{s.prefix}{String(s.nextNo).padStart(s.width, '0')}</option>)}</NativeSelect></Label>
                <Button variant="primary" disabled={act.busy || !preview.shipments.length || !f.seriesId} onClick={create}>Create invoice</Button>
              </div>
            </div>
          )}
        </Card>
      )}
      <Card>
        <ErrorBox error={list.error} />
        <ErrorBox error={lockAct.error} />
        {can('invoice:update') && (
          <div className="row" style={{ marginBottom: 8 }}>
            <span className="muted">{lockMsg}</span>
            <div className="spacer" />
            <Button disabled={lockAct.busy} onClick={lockAll}>Lock all invoices</Button>
          </div>
        )}
        <Table>
          <TableHeader><TableRow><TableHead>Invoice</TableHead><TableHead>Date</TableHead><TableHead>Customer</TableHead><TableHead>Period</TableHead><TableHead className="r">AWBs</TableHead><TableHead className="r">Taxable</TableHead><TableHead className="r">Total</TableHead><TableHead>Status</TableHead><TableHead>Lock</TableHead></TableRow></TableHeader>
          <TableBody>
            {list.data?.map((i) => (
              <TableRow key={i.id}>
                <TableCell><Link href={`/invoices/${i.id}`}>{i.invoiceNo}</Link></TableCell><TableCell>{fmt.date(i.invoiceDate)}</TableCell><TableCell>{i.customer.name}</TableCell>
                <TableCell>{fmt.date(i.periodFrom)} – {fmt.date(i.periodTo)}</TableCell><TableCell className="r">{i._count.shipments}</TableCell>
                <TableCell className="r">{fmt.money(i.taxableAmount)}</TableCell><TableCell className="r">{fmt.money(i.total)}</TableCell><TableCell><Badge value={i.status} /></TableCell>
                <TableCell>{i.status !== 'CANCELLED' && <span className={i.locked ? 'lock-tag' : 'lock-tag open'}>{i.locked ? 'Locked' : 'Open'}</span>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
