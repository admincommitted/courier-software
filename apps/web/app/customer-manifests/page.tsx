'use client';

import { FormEvent, useState } from 'react';
import ManifestDetail from '@/components/ManifestDetail';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt, openFile } from '@/lib/api';
import { qs } from '@/lib/reports';

/** ITD Manifest > Customer Incoming Transfer Manifest: list with filters, receive by scan, and make one for a customer. */
export default function CustomerManifests() {
  const [flt, setFlt] = useState({ manifestNo: '', customerId: '', hubId: '', awbNo: '', status: '', from: '', to: '' });
  const list = useApi<any[]>(`/customer-manifests?${qs(flt)}`);
  const customers = useApi<{ items: any[] }>('/customers?pageSize=500&active=true');
  const hubs = useApi<any[]>('/hubs');
  const [open, setOpen] = useState<any | null>(null);
  const [make, setMake] = useState(false);
  const [nf, setNf] = useState({ customerId: '', hubId: '', bags: '0', vehicleNo: '', remarks: '' });
  const [pick, setPick] = useState<string[]>([]);
  const avail = useApi<any[]>(make && nf.customerId ? `/customer-manifests/available/${nf.customerId}` : null);
  const act = useAction();
  const set = (k: string, v: string) => setFlt({ ...flt, [k]: v });

  async function view(id: string) {
    const r = await act.run(() => api(`/customer-manifests/${id}`));
    if (r) setOpen(r);
  }
  async function create(e: FormEvent) {
    e.preventDefault();
    const r: any = await act.run(() => api('/customer-manifests', { body: { ...nf, bags: Number(nf.bags || 0), hubId: nf.hubId || null, awbNos: pick } }));
    if (r) { setMake(false); setPick([]); setOpen(r); await list.reload(); }
  }

  return (
    <Shell title="Customer incoming manifests">
      <div className="row" style={{ marginBottom: 10 }}>
        <h1 style={{ margin: 0 }}>Customer incoming manifests</h1>
        <div className="spacer" />
        {can('transfer:export') && <Button onClick={() => openFile(`/customer-manifests/export.csv?${qs(flt)}`, 'customer-incoming-manifests.csv')}>Export</Button>}
        {can('transfer:create') && <Button variant="primary" onClick={() => { setMake(!make); setOpen(null); }}>New manifest for a customer</Button>}
      </div>
      <Card className="compact filters">
        <Label>Manifest no.<Input value={flt.manifestNo} onChange={(e) => set('manifestNo', e.target.value)} /></Label>
        <Label>AWB no.<Input value={flt.awbNo} onChange={(e) => set('awbNo', e.target.value)} /></Label>
        <Label>Customer<NativeSelect value={flt.customerId} onChange={(e) => set('customerId', e.target.value)}><option value="">All</option>{customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>
        <Label>Hub<NativeSelect value={flt.hubId} onChange={(e) => set('hubId', e.target.value)}><option value="">All</option>{hubs.data?.map((h) => <option key={h.id} value={h.id}>{h.code}</option>)}</NativeSelect></Label>
        <Label>Status<NativeSelect value={flt.status} onChange={(e) => set('status', e.target.value)}><option value="">All</option>{['SUBMITTED', 'PARTIAL', 'RECEIVED', 'CANCELLED'].map((s) => <option key={s}>{s}</option>)}</NativeSelect></Label>
        <Label>From<Input type="date" value={flt.from} onChange={(e) => set('from', e.target.value)} /></Label>
        <Label>To<Input type="date" value={flt.to} onChange={(e) => set('to', e.target.value)} /></Label>
      </Card>
      <ErrorBox error={act.error || list.error} />
      {make && (
        <form className="panel compact sf" onSubmit={create}>
          <fieldset>
            <legend>New manifest</legend>
            <div className="form-grid">
              <Label>Customer<NativeSelect value={nf.customerId} onChange={(e) => { setNf({ ...nf, customerId: e.target.value }); setPick([]); }} required><option value="">Select…</option>{customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>
              <Label>Receiving hub<NativeSelect value={nf.hubId} onChange={(e) => setNf({ ...nf, hubId: e.target.value })}><option value="">Customer's pickup hub</option>{hubs.data?.map((h) => <option key={h.id} value={h.id}>{h.code} · {h.name}</option>)}</NativeSelect></Label>
              <Label>Bags<Input type="number" min="0" value={nf.bags} onChange={(e) => setNf({ ...nf, bags: e.target.value })} /></Label>
              <Label>Vehicle no.<Input value={nf.vehicleNo} onChange={(e) => setNf({ ...nf, vehicleNo: e.target.value.toUpperCase() })} /></Label>
              <Label className="sf-wide">Remarks<Input value={nf.remarks} onChange={(e) => setNf({ ...nf, remarks: e.target.value })} /></Label>
            </div>
          </fieldset>
          {avail.data && (
            <Table className="dense">
              <TableHeader><TableRow><TableHead><Input type="checkbox" checked={pick.length > 0 && pick.length === avail.data.length} onChange={(e) => setPick(e.target.checked ? avail.data!.map((s) => s.awbNo) : [])} /></TableHead><TableHead>AWB</TableHead><TableHead>Booked</TableHead><TableHead>Reference</TableHead><TableHead>Consignee</TableHead><TableHead>Dest.</TableHead><TableHead className="r">PCS</TableHead><TableHead className="r">Weight</TableHead></TableRow></TableHeader>
              <TableBody>
                {avail.data.length === 0 && <TableRow><TableCell colSpan={8} className="muted">No open AWBs for this customer.</TableCell></TableRow>}
                {avail.data.map((s) => (
                  <TableRow key={s.id} className={pick.includes(s.awbNo) ? 'sel' : ''}>
                    <TableCell><Input type="checkbox" checked={pick.includes(s.awbNo)} onChange={(e) => setPick(e.target.checked ? [...pick, s.awbNo] : pick.filter((a) => a !== s.awbNo))} /></TableCell>
                    <TableCell>{s.awbNo}</TableCell><TableCell>{fmt.date(s.bookingDate)}</TableCell><TableCell>{s.referenceNo}</TableCell><TableCell>{s.consignee?.name}</TableCell><TableCell>{s.destCountry}</TableCell><TableCell className="r">{s.pieces}</TableCell><TableCell className="r">{Number(s.actualWeight)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <div className="row" style={{ marginTop: 8 }}><span className="muted">{pick.length} AWBs selected</span><div className="spacer" /><Button type="button" onClick={() => setMake(false)}>Close</Button><Button type="submit" variant="primary" disabled={act.busy || pick.length === 0}>Create manifest</Button></div>
        </form>
      )}
      {open && <ManifestDetail key={open.id} m={open} staff onChange={(m) => { setOpen(m); list.reload(); }} onClose={() => setOpen(null)} />}
      <Card className="compact">
        <Table className="dense">
          <TableHeader><TableRow><TableHead>Manifest no.</TableHead><TableHead>Date</TableHead><TableHead>Customer</TableHead><TableHead>Hub</TableHead><TableHead className="r">AWBs</TableHead><TableHead className="r">Parcels</TableHead><TableHead className="r">Weight</TableHead><TableHead className="r">Received</TableHead><TableHead className="r">Bags</TableHead><TableHead>Status</TableHead><TableHead>Created</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {list.data?.length === 0 && <TableRow><TableCell colSpan={12} className="muted">No manifests found.</TableCell></TableRow>}
            {list.data?.map((m) => (
              <TableRow key={m.id} className={open?.id === m.id ? 'sel' : ''}>
                <TableCell>{m.manifestNo}</TableCell><TableCell>{fmt.date(m.manifestDate)}</TableCell><TableCell>{m.customer.code} · {m.customer.name}</TableCell><TableCell>{m.hub?.code}</TableCell>
                <TableCell className="r">{m.awbs}</TableCell><TableCell className="r">{m.parcels}</TableCell><TableCell className="r">{m.weight}</TableCell><TableCell className="r">{m.received}/{m.awbs}</TableCell><TableCell className="r">{m.bags}</TableCell>
                <TableCell><Badge value={m.status} /></TableCell><TableCell>{fmt.dateTime(m.createdAt)}</TableCell>
                <TableCell><Button variant="link" onClick={() => view(m.id)}>{m.status === 'SUBMITTED' || m.status === 'PARTIAL' ? 'Open / receive' : 'Open'}</Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
