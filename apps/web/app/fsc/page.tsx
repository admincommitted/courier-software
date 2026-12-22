'use client';

import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';
import { qs } from '@/lib/reports';

const blank = { id: '', side: 'SALES', customerId: '', serviceId: '', vendorId: '', percent: '', effectiveFrom: '', effectiveTo: '', active: true };

/** ITD FSC master: fuel surcharge % by sales / purchase, customer, service and vendor, with dates. */
export default function FscMaster() {
  const vendorView = can('awb.vendor:view');
  const [flt, setFlt] = useState({ side: '', customerId: '', serviceId: '', vendorId: '', active: '', on: '' });
  const list = useApi<any[]>(`/rates/fsc?${qs(flt)}`);
  const customers = useApi<{ items: any[] }>('/customers?pageSize=500');
  const services = useApi<any[]>('/services');
  const vendors = useApi<any[]>(vendorView ? '/vendors' : null);
  const [f, setF] = useState(blank);
  const act = useAction();
  const edit = can('contracts:update');

  async function save(e: FormEvent) {
    e.preventDefault();
    const body = {
      side: f.side, customerId: f.side === 'SALES' ? f.customerId || null : null, serviceId: f.serviceId || null, vendorId: f.vendorId || null,
      percent: Number(f.percent), effectiveFrom: f.effectiveFrom, effectiveTo: f.effectiveTo || null, active: f.active,
    };
    const ok = await act.run(() => (f.id ? api(`/rates/fsc/${f.id}`, { method: 'PATCH', body }) : api('/rates/fsc', { body })));
    if (ok) {
      setF(blank);
      await list.reload();
    }
  }

  const opt = (rows: any[] | null | undefined, label: (x: any) => string) => rows?.map((x) => <option key={x.id} value={x.id}>{label(x)}</option>);
  const custOpts = opt(customers.data?.items, (c) => `${c.code} · ${c.name}`);
  const svcOpts = opt(services.data, (s) => s.code);
  const vendOpts = opt(vendors.data, (v) => v.code);

  return (
    <Shell title="FSC">
      <h1>FSC (fuel surcharge)</h1>
      <p className="muted" style={{ marginTop: -6 }}>The most specific rule in force on the booking date is used: customer, then service, then vendor. A customer&apos;s own rate contract FSC still wins.</p>
      {can('contracts:create') && (
        <form className="panel" onSubmit={save}>
          <h2>{f.id ? 'Edit FSC' : 'New FSC'}</h2>
          <div className="grid6">
            <Label>Billing type<NativeSelect value={f.side} onChange={(e) => setF({ ...f, side: e.target.value, customerId: e.target.value === 'SALES' ? f.customerId : '' })}><option value="SALES">Sales</option>{vendorView && <option value="PURCHASE">Purchase</option>}</NativeSelect></Label>
            <Label>Customer<NativeSelect value={f.customerId} disabled={f.side !== 'SALES'} onChange={(e) => setF({ ...f, customerId: e.target.value })}><option value="">All customers</option>{custOpts}</NativeSelect></Label>
            <Label>Service<NativeSelect value={f.serviceId} onChange={(e) => setF({ ...f, serviceId: e.target.value })}><option value="">All services</option>{svcOpts}</NativeSelect></Label>
            {vendorView && <Label>Vendor<NativeSelect value={f.vendorId} onChange={(e) => setF({ ...f, vendorId: e.target.value })}><option value="">All vendors</option>{vendOpts}</NativeSelect></Label>}
            <Label>Percentage<Input type="number" min="0" max="100" step="0.01" value={f.percent} onChange={(e) => setF({ ...f, percent: e.target.value })} required /></Label>
            <Label>Effective from<Input type="date" value={f.effectiveFrom} onChange={(e) => setF({ ...f, effectiveFrom: e.target.value })} required /></Label>
            <Label>Effective to<Input type="date" value={f.effectiveTo} onChange={(e) => setF({ ...f, effectiveTo: e.target.value })} /></Label>
            <Label>Status<NativeSelect value={f.active ? '1' : '0'} onChange={(e) => setF({ ...f, active: e.target.value === '1' })}><option value="1">Active</option><option value="0">Inactive</option></NativeSelect></Label>
            <Label className="btn-cell"><span className="row" style={{ gap: 6 }}>{f.id && <Button type="button" onClick={() => setF(blank)}>Cancel</Button>}<Button type="submit" variant="primary" disabled={act.busy}>{f.id ? 'Update' : 'Save'}</Button></span></Label>
          </div>
        </form>
      )}
      <ErrorBox error={act.error || list.error} />
      <Card>
        <div className="row" style={{ marginBottom: 10 }}>
          {vendorView && <Label>Billing type<NativeSelect value={flt.side} onChange={(e) => setFlt({ ...flt, side: e.target.value })}><option value="">All</option><option value="SALES">Sales</option><option value="PURCHASE">Purchase</option></NativeSelect></Label>}
          <Label>Customer<NativeSelect value={flt.customerId} onChange={(e) => setFlt({ ...flt, customerId: e.target.value })}><option value="">All</option>{custOpts}</NativeSelect></Label>
          <Label>Service<NativeSelect value={flt.serviceId} onChange={(e) => setFlt({ ...flt, serviceId: e.target.value })}><option value="">All</option>{svcOpts}</NativeSelect></Label>
          {vendorView && <Label>Vendor<NativeSelect value={flt.vendorId} onChange={(e) => setFlt({ ...flt, vendorId: e.target.value })}><option value="">All</option>{vendOpts}</NativeSelect></Label>}
          <Label>In force on<Input type="date" value={flt.on} onChange={(e) => setFlt({ ...flt, on: e.target.value })} /></Label>
          <Label>Status<NativeSelect value={flt.active} onChange={(e) => setFlt({ ...flt, active: e.target.value })}><option value="">All</option><option value="true">Active</option><option value="false">Inactive</option></NativeSelect></Label>
        </div>
        <Table className="dense">
          <TableHeader><TableRow><TableHead>Billing type</TableHead><TableHead>Customer</TableHead><TableHead>Service</TableHead>{vendorView && <TableHead>Vendor</TableHead>}<TableHead>Effective from</TableHead><TableHead>Effective to</TableHead><TableHead className="r">FSC %</TableHead><TableHead>Status</TableHead>{edit && <TableHead></TableHead>}</TableRow></TableHeader>
          <TableBody>
            {list.data?.map((r) => (
              <TableRow key={r.id}>
                <TableCell>{r.side === 'SALES' ? 'Sales' : 'Purchase'}</TableCell>
                <TableCell>{r.customer ? `${r.customer.code} · ${r.customer.name}` : <span className="muted">All</span>}</TableCell>
                <TableCell>{r.service?.code ?? <span className="muted">All</span>}</TableCell>
                {vendorView && <TableCell>{r.vendor?.code ?? <span className="muted">All</span>}</TableCell>}
                <TableCell>{fmt.date(r.effectiveFrom)}</TableCell><TableCell>{r.effectiveTo ? fmt.date(r.effectiveTo) : '–'}</TableCell>
                <TableCell className="r">{Number(r.percent)}</TableCell><TableCell>{r.active ? 'Active' : 'Inactive'}</TableCell>
                {edit && (
                  <TableCell>
                    <Button variant="link" onClick={() => { setF({ id: r.id, side: r.side, customerId: r.customerId ?? '', serviceId: r.serviceId ?? '', vendorId: r.vendorId ?? '', percent: String(Number(r.percent)), effectiveFrom: r.effectiveFrom.slice(0, 10), effectiveTo: r.effectiveTo?.slice(0, 10) ?? '', active: r.active }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</Button>
                    {can('contracts:delete') && <Button variant="link" style={{ marginLeft: 10 }} disabled={act.busy} onClick={() => { if (window.confirm('Delete this FSC rule?')) void act.run(async () => { await api(`/rates/fsc/${r.id}`, { method: 'DELETE' }); await list.reload(); }); }}>Delete</Button>}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {list.data && !list.data.length && <p className="muted">No FSC rules yet.</p>}
      </Card>
    </Shell>
  );
}
