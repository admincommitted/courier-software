'use client';

import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can } from '@/lib/api';

type Pin = { id: string; country: string; pincode: string; city: string; state: string | null; hubCode: string | null; oda: boolean; serviceable: boolean; code: string | null; district: string | null; brandingPickup: boolean; brandingDelivery: boolean; zoneCodes: string | null };
const blank = { country: 'IN', pincode: '', city: '', state: '', hubCode: '', oda: false, serviceable: true, code: '', district: '', brandingPickup: false, brandingDelivery: false, zoneCodes: '' };

/** Pincode master: city / state / hub autofill on the booking form, ODA and not-serviceable pincodes. */
export default function Pincodes() {
  const [q, setQ] = useState('');
  const [oda, setOda] = useState('');
  const list = useApi<Pin[]>(`/pincodes?${new URLSearchParams({ ...(q ? { q } : {}), ...(oda ? { oda } : {}) })}`);
  const act = useAction();
  const [f, setF] = useState(blank);
  const [csv, setCsv] = useState('');
  const [res, setRes] = useState<any>(null);
  const edit = can('hubs:update');

  async function save(e: FormEvent) {
    e.preventDefault();
    if (await act.run(() => api('/pincodes', { method: 'PUT', body: { ...f, state: f.state || null, hubCode: f.hubCode || null, code: f.code || null, district: f.district || null, zoneCodes: f.zoneCodes || null } }))) {
      setF(blank);
      await list.reload();
    }
  }
  async function importCsv() {
    const r = await act.run(() => api('/pincodes/import', { body: { csv } }));
    if (r) {
      setRes(r);
      await list.reload();
    }
  }

  return (
    <Shell title="Pincodes">
      <h1>Pincode master</h1>
      <ErrorBox error={act.error || list.error} />
      {edit && (
        <div className="grid2">
          <form className="panel" onSubmit={save}>
            <h2>Add / change a pincode</h2>
            <div className="grid3">
              <Label>Country<Input maxLength={2} value={f.country} onChange={(e) => setF({ ...f, country: e.target.value.toUpperCase() })} /></Label>
              <Label>Pincode<Input required value={f.pincode} onChange={(e) => setF({ ...f, pincode: e.target.value })} /></Label>
              <Label>City<Input required value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Label>
              <Label>State<Input value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} /></Label>
              <Label>Hub code<Input value={f.hubCode} onChange={(e) => setF({ ...f, hubCode: e.target.value.toUpperCase() })} /></Label>
              <Label>Code<Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Label>
              <Label>District<Input value={f.district} onChange={(e) => setF({ ...f, district: e.target.value })} /></Label>
              <Label>Zones<Input placeholder="zone codes, comma separated" value={f.zoneCodes} onChange={(e) => setF({ ...f, zoneCodes: e.target.value.toUpperCase() })} /></Label>
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <Label style={{ flexDirection: 'row', gap: 6 }}><Input type="checkbox" checked={f.oda} onChange={(e) => setF({ ...f, oda: e.target.checked })} />Out of delivery area (ODA)</Label>
              <Label style={{ flexDirection: 'row', gap: 6 }}><Input type="checkbox" checked={f.serviceable} onChange={(e) => setF({ ...f, serviceable: e.target.checked })} />Serviceable</Label>
              <Label style={{ flexDirection: 'row', gap: 6 }}><Input type="checkbox" checked={f.brandingPickup} onChange={(e) => setF({ ...f, brandingPickup: e.target.checked })} />Branding pickup available</Label>
              <Label style={{ flexDirection: 'row', gap: 6 }}><Input type="checkbox" checked={f.brandingDelivery} onChange={(e) => setF({ ...f, brandingDelivery: e.target.checked })} />Branding delivery available</Label>
              <div className="spacer" />
              <Button type="submit" variant="primary" disabled={act.busy}>Save</Button>
            </div>
          </form>
          <Card>
            <h2>Import CSV</h2>
            <p className="muted" style={{ marginTop: 0 }}>Columns: pincode, city, state, hub, oda (yes/no), serviceable (yes/no), country (default IN).</p>
            <Input type="file" accept=".csv,text/csv" onChange={async (e) => { const x = e.target.files?.[0]; if (x) setCsv(await x.text()); }} />
            <div className="row" style={{ marginTop: 8 }}>
              <span className="muted">{csv ? `${csv.split('\n').length - 1} rows ready` : ''}</span>
              <div className="spacer" />
              <Button disabled={!csv || act.busy} onClick={importCsv}>Import</Button>
            </div>
            {res && <p>{res.saved} of {res.rows} saved{res.errors.length ? `, ${res.errors.length} with errors (first: row ${res.errors[0].row} ${res.errors[0].error})` : ''}.</p>}
          </Card>
        </div>
      )}
      <Card>
        <div className="row" style={{ marginBottom: 8 }}>
          <Input placeholder="Pincode or city" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} />
          <NativeSelect value={oda} onChange={(e) => setOda(e.target.value)}><option value="">All</option><option value="true">ODA only</option><option value="false">Not ODA</option></NativeSelect>
          <span className="muted">{list.data?.length ?? 0} shown (max 200)</span>
        </div>
        <Table>
          <TableHeader><TableRow><TableHead>Country</TableHead><TableHead>Pincode</TableHead><TableHead>City</TableHead><TableHead>State</TableHead><TableHead>District</TableHead><TableHead>Hub</TableHead><TableHead>Zones</TableHead><TableHead>ODA</TableHead><TableHead>Serviceable</TableHead><TableHead>Branding</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {(list.data ?? []).map((p) => (
              <TableRow key={p.id}>
                <TableCell>{p.country}</TableCell><TableCell><b>{p.pincode}</b></TableCell><TableCell>{p.city}</TableCell><TableCell>{p.state ?? ''}</TableCell><TableCell>{p.district ?? ''}</TableCell><TableCell>{p.hubCode ?? ''}</TableCell><TableCell>{p.zoneCodes ?? ''}</TableCell>
                <TableCell>{p.oda ? <Badge value="ON_HOLD">ODA</Badge> : '–'}</TableCell><TableCell>{p.serviceable ? 'Yes' : <span className="neg">No</span>}</TableCell><TableCell>{[p.brandingPickup && 'Pickup', p.brandingDelivery && 'Delivery'].filter(Boolean).join(', ') || '–'}</TableCell>
                <TableCell>{edit && <Button variant="link" onClick={() => setF({ country: p.country, pincode: p.pincode, city: p.city, state: p.state ?? '', hubCode: p.hubCode ?? '', oda: p.oda, serviceable: p.serviceable, code: p.code ?? '', district: p.district ?? '', brandingPickup: p.brandingPickup, brandingDelivery: p.brandingDelivery, zoneCodes: p.zoneCodes ?? '' })}>Edit</Button>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
