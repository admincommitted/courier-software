'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt, openFile } from '@/lib/api';

const blank = { hubId: '', vendorId: '', mode: 'AIR', flightNo: '', airline: '', mawbNo: '', runNo: '', vehicleNo: '', lineHaulVendorId: '', destHubId: '', cdNo: '' };
const noFilter = { q: '', awbNo: '', status: '', hubId: '', vendorId: '', lineHaulVendorId: '', from: '', to: '' };

export default function Manifests() {
  const router = useRouter();
  const [flt, setFlt] = useState(noFilter);
  const [applied, setApplied] = useState(noFilter);
  const qs = new URLSearchParams(Object.entries(applied).filter(([, v]) => v)).toString();
  const list = useApi<any[]>(`/manifests?${qs}`);
  const hubs = useApi<any[]>('/hubs');
  const vendors = useApi<any[]>('/vendors');
  const flights = useApi<{ items: any[] }>('/masters/flight?pageSize=200');
  const [f, setF] = useState(blank);
  const act = useAction();
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const fs = (k: keyof typeof noFilter) => (e: { target: { value: string } }) => setFlt({ ...flt, [k]: e.target.value });

  async function create(e: FormEvent) {
    e.preventDefault();
    const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v));
    const m = await act.run(() => api('/manifests', { body }));
    if (m) router.push(`/manifests/${m.id}`);
  }

  const hubOpts = hubs.data?.map((h) => <option key={h.id} value={h.id}>{h.code}</option>);
  const vendorOpts = vendors.data?.map((v) => <option key={v.id} value={v.id}>{v.code} · {v.name}</option>);

  return (
    <Shell title="Manifests">
      <h1>Manifests</h1>
      {can('manifest:create') && (
        <form className="panel" onSubmit={create}>
          <h2>New manifest</h2>
          <div className="grid6">
            <Label>Hub<NativeSelect value={f.hubId} onChange={set('hubId')} required><option value="">Select…</option>{hubOpts}</NativeSelect></Label>
            <Label>Vendor<NativeSelect value={f.vendorId} onChange={set('vendorId')} required><option value="">Select…</option>{vendorOpts}</NativeSelect></Label>
            <Label>Mode<NativeSelect value={f.mode} onChange={set('mode')}><option>AIR</option><option>SURFACE</option><option>OCEAN</option></NativeSelect></Label>
            <Label>Flight<Input list="flight-master" value={f.flightNo} onChange={(e) => setF({ ...f, flightNo: e.target.value.toUpperCase() })} /><datalist id="flight-master">{(flights.data?.items ?? []).filter((x: any) => x.active).map((x: any) => <option key={x.id} value={x.data?.number}>{x.name}</option>)}</datalist></Label>
            <Label>Airline<Input value={f.airline} onChange={set('airline')} /></Label>
            <Label>MAWB / master no.<Input value={f.mawbNo} onChange={set('mawbNo')} /></Label>
            <Label>Run no.<Input value={f.runNo} onChange={set('runNo')} /></Label>
            <Label>Vehicle no.<Input value={f.vehicleNo} onChange={(e) => setF({ ...f, vehicleNo: e.target.value.toUpperCase() })} /></Label>
            <Label>Line haul vendor<NativeSelect value={f.lineHaulVendorId} onChange={set('lineHaulVendorId')}><option value="">–</option>{vendorOpts}</NativeSelect></Label>
            <Label>Destination hub<NativeSelect value={f.destHubId} onChange={set('destHubId')}><option value="">–</option>{hubOpts}</NativeSelect></Label>
            <Label>Vendor CD no.<Input value={f.cdNo} onChange={set('cdNo')} /></Label>
            <Label className="btn-cell"><Button type="submit" variant="primary" disabled={act.busy}>Create manifest</Button></Label>
          </div>
        </form>
      )}
      <ErrorBox error={act.error || list.error} />
      <Card>
        <form className="row" style={{ marginBottom: 10 }} onSubmit={(e) => { e.preventDefault(); setApplied(flt); }}>
          <Label>Search<Input placeholder="Manifest / MAWB / run / vehicle / CD" value={flt.q} onChange={fs('q')} /></Label>
          <Label>AWB / parcel<Input value={flt.awbNo} onChange={fs('awbNo')} style={{ width: 120 }} /></Label>
          <Label>Hub<NativeSelect value={flt.hubId} onChange={fs('hubId')}><option value="">All</option>{hubOpts}</NativeSelect></Label>
          <Label>Vendor<NativeSelect value={flt.vendorId} onChange={fs('vendorId')}><option value="">All</option>{vendorOpts}</NativeSelect></Label>
          <Label>Line haul<NativeSelect value={flt.lineHaulVendorId} onChange={fs('lineHaulVendorId')}><option value="">All</option>{vendorOpts}</NativeSelect></Label>
          <Label>Status<NativeSelect value={flt.status} onChange={fs('status')}>{['', 'OPEN', 'CLOSED', 'DISPATCHED'].map((s) => <option key={s} value={s}>{s || 'All'}</option>)}</NativeSelect></Label>
          <Label>From<Input type="date" value={flt.from} onChange={fs('from')} /></Label>
          <Label>To<Input type="date" value={flt.to} onChange={fs('to')} /></Label>
          <Button type="submit" variant="primary">Filter</Button>
          <Button type="button" onClick={() => { setFlt(noFilter); setApplied(noFilter); }}>Reset</Button>
          <div className="spacer" />
          {can('manifest:export') && <Button type="button" disabled={act.busy} onClick={() => act.run(() => openFile(`/manifests/billing.csv?${qs}`, 'manifest-billing.csv'))}>Export billing</Button>}
        </form>
        <div style={{ overflowX: 'auto' }}>
        <Table className="dense">
          <TableHeader><TableRow><TableHead>Manifest</TableHead><TableHead>Date</TableHead><TableHead>Hub</TableHead><TableHead>Dest. hub</TableHead><TableHead>Vendor</TableHead><TableHead>Line haul</TableHead><TableHead>MAWB</TableHead><TableHead>Run</TableHead><TableHead>Flight</TableHead><TableHead>Vehicle</TableHead><TableHead className="r">Bags</TableHead><TableHead className="r">AWBs</TableHead><TableHead className="r">Pcs</TableHead><TableHead className="r">Actual</TableHead><TableHead className="r">Chg wt</TableHead><TableHead className="r">Vendor wt</TableHead><TableHead className="r">Charges</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {list.data?.map((m) => (
              <TableRow key={m.id}>
                <TableCell><Link href={`/manifests/${m.id}`}>{m.manifestNo}</Link></TableCell><TableCell>{fmt.date(m.manifestDate ?? m.createdAt)}</TableCell><TableCell>{m.hub.code}</TableCell><TableCell>{m.destHubCode ?? ''}</TableCell>
                <TableCell>{m.vendor.code}</TableCell><TableCell>{m.lineHaulVendorCode ?? ''}</TableCell><TableCell>{m.mawbNo}</TableCell><TableCell>{m.runNo}</TableCell><TableCell>{m.flightNo}</TableCell><TableCell>{m.vehicleNo}</TableCell>
                <TableCell className="r">{m.bagCount}</TableCell><TableCell className="r">{m.awbCount}</TableCell><TableCell className="r">{m.pieces}</TableCell><TableCell className="r">{m.actualWeight}</TableCell><TableCell className="r">{m.chargeableWeight}</TableCell>
                <TableCell className="r">{m.vendorWeight != null ? Number(m.vendorWeight) : ''}</TableCell><TableCell className="r">{m.chargeTotal ? fmt.money(m.chargeTotal) : ''}</TableCell><TableCell><Badge value={m.status} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </div>
      </Card>
    </Shell>
  );
}
