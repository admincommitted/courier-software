'use client';

import { FormEvent, useState } from 'react';
import PartySettings from '@/components/PartySettings';
import HistoryButton from '@/components/History';
import Shell from '@/components/Shell';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

export default function VendorsServices() {
  const vendors = useApi<any[]>('/vendors');
  const carriers = useApi<any[]>('/carriers');
  const zones = useApi<any[]>('/zones');
  const [v, setV] = useState({ code: '', name: '', carrierCode: 'manual' });
  const [s, setS] = useState({ code: '', name: '', vendorId: '', carrierServiceCode: '', credentialProfile: '', volumetricDivisor: '5000', weightRounding: '0.5' });
  const [fuel, setFuel] = useState({ vendorId: '', percent: '', effectiveFrom: new Date().toISOString().slice(0, 10) });
  const [z, setZ] = useState({ code: '', name: '', countries: '' });
  const act = useAction();
  const [open, setOpen] = useState<{ kind: 'service' | 'vendor'; id: string; title: string } | null>(null);

  const submit = (fn: () => Promise<unknown>) => async (e: FormEvent) => {
    e.preventDefault();
    if ((await act.run(fn)) !== undefined) {
      await vendors.reload();
      await zones.reload();
    }
  };

  return (
    <Shell title="Vendors & services">
      <div className="row"><h1 style={{ margin: 0 }}>Vendors, services & zones</h1><div className="spacer" /><a href="/api-mapping">API mapping &amp; credentials status →</a></div>
      <ErrorBox error={act.error || vendors.error} />
      {open && <PartySettings key={open.kind + open.id} {...open} onClose={() => setOpen(null)} />}
      {vendors.data?.map((vd) => (
        <Card key={vd.id}>
          <div className="row"><h2 style={{ margin: 0 }}>{vd.name} <span className="muted">({vd.code} · adapter: {vd.carrierCode})</span></h2><div className="spacer" /><Button variant="link" onClick={() => setOpen({ kind: 'vendor', id: vd.id, title: `Vendor ${vd.code} · settings` })}>Vendor settings</Button><HistoryButton entity="vendor" id={vd.id} title={`Vendor ${vd.code}`} /></div>
          <Table>
            <TableHeader><TableRow><TableHead>Service</TableHead><TableHead>Name</TableHead><TableHead>Carrier code</TableHead><TableHead>Credential profile</TableHead><TableHead className="r">Vol. divisor</TableHead><TableHead className="r">Rounding</TableHead><TableHead>Auto-book</TableHead><TableHead>Active</TableHead><TableHead></TableHead></TableRow></TableHeader>
            <TableBody>{vd.services.map((sv: any) => <TableRow key={sv.id}><TableCell>{sv.code}</TableCell><TableCell>{sv.name}</TableCell><TableCell>{sv.carrierServiceCode}</TableCell><TableCell>{sv.credentialProfile ? `CARRIER_${sv.credentialProfile}_*` : '–'}</TableCell><TableCell className="r">{sv.volumetricDivisor}</TableCell><TableCell className="r">{Number(sv.weightRounding)}</TableCell><TableCell>{sv.autoBook ? 'Yes' : 'No'}</TableCell><TableCell>{sv.active ? 'Yes' : 'No'}</TableCell><TableCell className="nowrap"><Button variant="link" onClick={() => setOpen({ kind: 'service', id: sv.id, title: `Service ${sv.code} · settings` })}>Settings</Button><HistoryButton entity="service" id={sv.id} title={`Service ${sv.code}`} /></TableCell></TableRow>)}</TableBody>
          </Table>
        </Card>
      ))}
      {can('vendors:create') && (
        <div className="grid2">
          <form className="panel" onSubmit={submit(() => api('/vendors', { body: v }))}>
            <h2>Add vendor</h2>
            <div className="grid3">
              <Label>Code<Input value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} required /></Label>
              <Label>Name<Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required /></Label>
              <Label>Carrier adapter<NativeSelect value={v.carrierCode} onChange={(e) => setV({ ...v, carrierCode: e.target.value })}>{carriers.data?.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</NativeSelect></Label>
            </div>
            <Button type="submit" variant="primary" style={{ marginTop: 10 }} disabled={act.busy}>Add vendor</Button>
          </form>
          <form className="panel" onSubmit={submit(() => api('/vendors/fuel', { body: { ...fuel, percent: Number(fuel.percent) } }))}>
            <h2>Fuel surcharge</h2>
            <div className="grid3">
              <Label>Vendor<NativeSelect value={fuel.vendorId} onChange={(e) => setFuel({ ...fuel, vendorId: e.target.value })} required><option value="">Select…</option>{vendors.data?.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</NativeSelect></Label>
              <Label>FSC %<Input type="number" min="0" max="100" step="0.01" value={fuel.percent} onChange={(e) => setFuel({ ...fuel, percent: e.target.value })} required /></Label>
              <Label>From<Input type="date" value={fuel.effectiveFrom} onChange={(e) => setFuel({ ...fuel, effectiveFrom: e.target.value })} required /></Label>
            </div>
            <Button type="submit" variant="primary" style={{ marginTop: 10 }} disabled={act.busy}>Save FSC</Button>
          </form>
        </div>
      )}
      {can('services:create') && (
        <form className="panel" onSubmit={submit(() => api('/services', { body: { ...s, volumetricDivisor: Number(s.volumetricDivisor), weightRounding: Number(s.weightRounding), credentialProfile: s.credentialProfile || null } }))}>
          <h2>Add service</h2>
          <div className="grid4">
            <Label>Code<Input value={s.code} onChange={(e) => setS({ ...s, code: e.target.value })} required /></Label>
            <Label>Name<Input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} required /></Label>
            <Label>Vendor<NativeSelect value={s.vendorId} onChange={(e) => setS({ ...s, vendorId: e.target.value })} required><option value="">Select…</option>{vendors.data?.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</NativeSelect></Label>
            <Label>Carrier product code<Input value={s.carrierServiceCode} onChange={(e) => setS({ ...s, carrierServiceCode: e.target.value })} /></Label>
            <Label>Credential profile (e.g. HPL)<Input value={s.credentialProfile} onChange={(e) => setS({ ...s, credentialProfile: e.target.value.toUpperCase() })} /></Label>
            <Label>Volumetric divisor<Input type="number" value={s.volumetricDivisor} onChange={(e) => setS({ ...s, volumetricDivisor: e.target.value })} /></Label>
            <Label>Weight rounding (kg)<Input type="number" step="0.001" value={s.weightRounding} onChange={(e) => setS({ ...s, weightRounding: e.target.value })} /></Label>
          </div>
          <p className="muted">API passwords are never stored here. Put them in the server's .env as CARRIER_&lt;PROFILE&gt;_USERNAME / _PASSWORD.</p>
          <Button type="submit" variant="primary" disabled={act.busy}>Add service</Button>
        </form>
      )}
      <Card>
        <h2>Zones</h2>
        <Table>
          <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Countries</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>{zones.data?.map((zn) => <TableRow key={zn.id}><TableCell>{zn.code}</TableCell><TableCell>{zn.name}</TableCell><TableCell>{zn.countries.map((c: any) => c.countryCode).join(', ')}</TableCell><TableCell><HistoryButton entity="zone" id={zn.id} title={`Zone ${zn.code}`} /></TableCell></TableRow>)}</TableBody>
        </Table>
        {can('zones:create') && (
          <form className="row" style={{ marginTop: 12 }} onSubmit={submit(() => api('/zones', { body: { code: z.code, name: z.name, countries: z.countries.split(/[\s,]+/).filter(Boolean) } }))}>
            <Label>Code<Input value={z.code} onChange={(e) => setZ({ ...z, code: e.target.value })} required /></Label>
            <Label>Name<Input value={z.name} onChange={(e) => setZ({ ...z, name: e.target.value })} required /></Label>
            <Label>Countries (ISO, comma separated)<Input value={z.countries} onChange={(e) => setZ({ ...z, countries: e.target.value.toUpperCase() })} placeholder="GB, IE" /></Label>
            <Button type="submit" disabled={act.busy}>Add zone</Button>
          </form>
        )}
      </Card>
    </Shell>
  );
}
