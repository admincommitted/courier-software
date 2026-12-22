'use client';

import { FormEvent, useState } from 'react';
import HistoryButton from '@/components/History';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea, useAction, useApi } from '@/components/ui';
import { api, can } from '@/lib/api';

const TYPES = ['ORIGIN', 'TRANSIT', 'DESTINATION', 'BRANCH', 'FRANCHISE'];
const TEXT: [string, string][] = [
  ['code', 'Code *'], ['name', 'Name *'], ['contractHead', 'Contract head'], ['phone', 'Contact no.'], ['email', 'Email'],
  ['airportCode', 'Airport code'], ['airportName', 'Airport name'], ['city', 'City'], ['state', 'State'], ['stateCode', 'State code'],
  ['country', 'Country (2 letters)'], ['trackingName', 'Name in tracking'], ['cashAwbRange', 'Cash AWB range'], ['otherAwbRange', 'Other AWB range'],
];
const UPPER = new Set(['code', 'airportCode', 'country', 'stateCode']);

/** ITD Master > Hub, all fields. */
export default function Hubs() {
  const list = useApi<any[]>('/hubs');
  const companies = useApi<any[]>(can('companies:view') ? '/companies' : null);
  const act = useAction();
  const [f, setF] = useState<Record<string, any> | null>(null);
  const [q, setQ] = useState('');
  const [type, setType] = useState('');

  async function save(e: FormEvent) {
    e.preventDefault();
    const { id, createdAt, ...body } = f!;
    for (const k of Object.keys(body)) if (body[k] === '') body[k] = null;
    if (!body.country) delete body.country;
    if (await act.run(() => api(id ? `/hubs/${id}` : '/hubs', { method: id ? 'PATCH' : 'POST', body }))) {
      setF(null);
      await list.reload();
    }
  }
  const co = (id?: string) => companies.data?.find((c) => c.id === id)?.code ?? '';
  const rows = (list.data ?? []).filter((h) => (!type || h.type === type) && (!q || `${h.code} ${h.name} ${h.city ?? ''}`.toLowerCase().includes(q.toLowerCase())));

  return (
    <Shell title="Hubs">
      <div className="row" style={{ marginBottom: 8 }}>
        <h1 style={{ margin: 0 }}>Hub master</h1>
        <div className="spacer" />
        {can('hubs:create') && <Button variant="primary" onClick={() => setF({ active: true, isDestination: false, country: 'IN' })}>New hub</Button>}
      </div>
      <ErrorBox error={act.error || list.error} />
      {f && (
        <form className="panel" onSubmit={save}>
          <h2>{f.id ? `Edit ${f.code}` : 'New hub'}</h2>
          <div className="grid4">
            {TEXT.map(([k, label]) => (
              <Label key={k}>{label}<Input required={label.endsWith('*')} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: UPPER.has(k) ? e.target.value.toUpperCase() : e.target.value })} /></Label>
            ))}
            <Label>Type<NativeSelect value={f.type ?? ''} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="">—</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</NativeSelect></Label>
            <Label>Company<NativeSelect value={f.companyId ?? ''} onChange={(e) => setF({ ...f, companyId: e.target.value })}><option value="">—</option>{(companies.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>
          </div>
          <Label style={{ marginTop: 8 }}>Address<Textarea rows={2} value={f.address ?? ''} onChange={(e) => setF({ ...f, address: e.target.value })} /></Label>
          <div className="row" style={{ marginTop: 8 }}>
            <Label className="check-inline"><Input type="checkbox" checked={!!f.isDestination} onChange={(e) => setF({ ...f, isDestination: e.target.checked })} />Is destination hub</Label>
            <Label className="check-inline"><Input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />Active</Label>
            <div className="spacer" />
            <Button type="button" onClick={() => setF(null)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={act.busy}>Save</Button>
          </div>
        </form>
      )}
      <Card>
        <div className="row" style={{ marginBottom: 8 }}>
          <Input placeholder="Code, name or city" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} />
          <NativeSelect value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</NativeSelect>
          <span className="muted">{rows.length} hubs</span>
        </div>
        <div className="table-scroll"><Table>
          <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Type</TableHead><TableHead>City</TableHead><TableHead>State</TableHead><TableHead>Airport</TableHead><TableHead>Contact</TableHead><TableHead>Company</TableHead><TableHead>Destination</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {rows.map((h) => (
              <TableRow key={h.id}>
                <TableCell><b>{h.code}</b></TableCell><TableCell>{h.name}</TableCell><TableCell>{h.type ?? ''}</TableCell><TableCell>{h.city ?? ''}</TableCell><TableCell>{h.state ?? ''}</TableCell><TableCell>{h.airportCode ?? ''}</TableCell>
                <TableCell>{[h.phone, h.email].filter(Boolean).join(' · ')}</TableCell><TableCell>{co(h.companyId)}</TableCell><TableCell>{h.isDestination ? 'Yes' : ''}</TableCell>
                <TableCell>{h.active ? <Badge value="DELIVERED">Active</Badge> : <Badge value="">Inactive</Badge>}</TableCell>
                <TableCell className="nowrap">{can('hubs:update') && <Button variant="link" onClick={() => setF({ ...h })}>Edit</Button>}<HistoryButton entity="hub" id={h.id} title={`Hub ${h.code}`} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table></div>
      </Card>
    </Shell>
  );
}
