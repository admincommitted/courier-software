'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

const nowLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

/** ITD Manifest > Master Tracking Event: one event on a MAWB / master no., added to all its AWBs. */
export default function MasterEvents() {
  const [term, setTerm] = useState('');
  const [masterNo, setMasterNo] = useState('');
  const data = useApi<any>(masterNo ? `/master-events?masterNo=${encodeURIComponent(masterNo)}` : null);
  const act = useAction();
  const [f, setF] = useState({ eventAt: nowLocal(), description: '', location: '' });
  const d = data.data;
  const add = async (e: FormEvent) => {
    e.preventDefault();
    const r = await act.run(() => api('/master-events', { body: { masterNo, eventAt: new Date(f.eventAt).toISOString(), description: f.description, location: f.location || undefined } }));
    if (r) { setF({ eventAt: nowLocal(), description: '', location: '' }); void data.reload(); }
  };
  const remove = async (id: string) => { if (confirm('Remove this event from every AWB on the master?') && (await act.run(() => api(`/master-events/${id}`, { method: 'DELETE' })))) void data.reload(); };

  return (
    <Shell title="Master tracking events">
      <h1>Master tracking events</h1>
      <form className="panel row compact" onSubmit={(e) => { e.preventDefault(); setMasterNo(term.trim().toUpperCase()); }}>
        <Label style={{ minWidth: 260 }}>Master / MAWB no.<Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="e.g. 176-12345675" required /></Label>
        <Button type="submit" variant="primary">Search</Button>
        <span className="muted">An event added here goes on every AWB of that master (AWB MAWB no. or its manifest's MAWB).</span>
      </form>
      <ErrorBox error={data.error || act.error} />
      {d && (
        <div className="fr" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <Card>
            <h2>Events on {d.masterNo}</h2>
            {can('tracking:create') && (
              <form className="row" onSubmit={add} style={{ marginBottom: 10 }}>
                <Label>Event date & time<Input type="datetime-local" value={f.eventAt} onChange={(e) => setF({ ...f, eventAt: e.target.value })} required /></Label>
                <Label style={{ flex: 1, minWidth: 200 }}>Event description<Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required minLength={2} maxLength={300} placeholder="Arrived at destination airport" /></Label>
                <Label>Location<Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} style={{ width: 120 }} /></Label>
                <Button type="submit" variant="primary" disabled={act.busy || !d.awbs.length}>Submit</Button>
              </form>
            )}
            <Table className="dense">
              <TableHeader><TableRow><TableHead>Event date/time</TableHead><TableHead>Description</TableHead><TableHead>Location</TableHead><TableHead className="r">AWBs</TableHead><TableHead>Added</TableHead><TableHead></TableHead></TableRow></TableHeader>
              <TableBody>
                {d.events.map((e: any) => (
                  <TableRow key={e.id}><TableCell>{fmt.dateTime(e.eventAt)}</TableCell><TableCell>{e.description}</TableCell><TableCell>{e.location ?? ''}</TableCell><TableCell className="r">{e.awbCount}</TableCell><TableCell>{fmt.dateTime(e.createdAt)}</TableCell><TableCell>{can('tracking:delete') && <Button variant="link-danger" onClick={() => remove(e.id)}>Remove</Button>}</TableCell></TableRow>
                ))}
                {!d.events.length && <TableRow><TableCell colSpan={6} className="muted">No events yet.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </Card>
          <Card>
            <h2>{d.awbs.length} AWBs on this master</h2>
            {!!d.manifests.length && <div className="muted" style={{ marginBottom: 6 }}>Manifests: {d.manifests.map((m: any) => <Link key={m.id} href={`/manifests/${m.id}`} style={{ marginRight: 8 }}>{m.manifestNo}{m.flightNo ? ` (${m.flightNo})` : ''}</Link>)}</div>}
            <div className="table-scroll" style={{ maxHeight: 480 }}>
              <Table className="dense">
                <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Destination</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                <TableBody>{d.awbs.map((s: any) => <TableRow key={s.id}><TableCell><Link href={`/shipments/${s.id}`}>{s.awbNo}</Link></TableCell><TableCell>{s.destCountry}</TableCell><TableCell><Badge value={s.status} /></TableCell></TableRow>)}
                  {!d.awbs.length && <TableRow><TableCell colSpan={3} className="muted">No AWBs carry this master no.</TableCell></TableRow>}</TableBody>
              </Table>
            </div>
          </Card>
        </div>
      )}
    </Shell>
  );
}
