'use client';

import { FormEvent, useState } from 'react';
import PortalShell from '@/components/PortalShell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, fmt } from '@/lib/api';

const tomorrow = () => { const d = new Date(Date.now() + 86_400_000); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };
const SLOTS = ['10:00 - 13:00', '13:00 - 16:00', '16:00 - 19:00'];
const blank = () => ({ contactName: '', phone: '', line1: '', line2: '', city: '', state: '', pincode: '', pickupDate: tomorrow(), timeSlot: SLOTS[0], pieces: '1', weight: '', remarks: '' });

export default function PortalPickups() {
  const list = useApi<any[]>('/portal/pickups');
  const [f, setF] = useState(blank());
  const [done, setDone] = useState<string | null>(null);
  const act = useAction();
  const set = (k: keyof ReturnType<typeof blank>) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = await act.run(() => api('/portal/pickups', { body: {
      contactName: f.contactName, phone: f.phone,
      address: { line1: f.line1, line2: f.line2 || undefined, city: f.city, state: f.state || undefined, pincode: f.pincode || undefined },
      pickupDate: f.pickupDate, timeSlot: f.timeSlot, pieces: Number(f.pieces || 1), weight: f.weight ? Number(f.weight) : undefined, remarks: f.remarks || undefined,
    } }));
    if (r) { setDone(r.pickupNo); setF(blank()); await list.reload(); }
  }

  return (
    <PortalShell title="Pickups">
      <h1>Request a pickup</h1>
      {done && <Card style={{ background: '#e3f4ea', borderColor: '#b7e1c6' }}>Pickup request {done} received. Our team will call before coming.</Card>}
      <ErrorBox error={act.error || list.error} />
      <form className="panel" onSubmit={submit}>
        <div className="grid4">
          <Label>Contact person *<Input value={f.contactName} onChange={set('contactName')} required /></Label>
          <Label>Phone *<Input value={f.phone} onChange={set('phone')} required minLength={5} /></Label>
          <Label>Pickup date *<Input type="date" value={f.pickupDate} min={new Date().toISOString().slice(0, 10)} onChange={set('pickupDate')} required /></Label>
          <Label>Time slot<NativeSelect value={f.timeSlot} onChange={set('timeSlot')}>{SLOTS.map((s) => <option key={s}>{s}</option>)}</NativeSelect></Label>
        </div>
        <div style={{ height: 8 }} />
        <div className="grid2">
          <Label>Address line 1 *<Input value={f.line1} onChange={set('line1')} required /></Label>
          <Label>Address line 2<Input value={f.line2} onChange={set('line2')} /></Label>
        </div>
        <div style={{ height: 8 }} />
        <div className="grid4">
          <Label>City *<Input value={f.city} onChange={set('city')} required /></Label>
          <Label>State<Input value={f.state} onChange={set('state')} /></Label>
          <Label>Pincode<Input value={f.pincode} onChange={set('pincode')} /></Label>
          <div className="row">
            <Label>Pieces<Input type="number" min="1" value={f.pieces} onChange={set('pieces')} style={{ width: 80 }} /></Label>
            <Label>Approx. kg<Input type="number" min="0" step="0.1" value={f.weight} onChange={set('weight')} style={{ width: 90 }} /></Label>
          </div>
        </div>
        <div style={{ height: 8 }} />
        <Label>Note for the pickup boy<Input value={f.remarks} onChange={set('remarks')} placeholder="Gate no., landmark, timing etc." /></Label>
        <div className="row" style={{ marginTop: 12 }}><div className="spacer" /><Button type="submit" variant="primary" disabled={act.busy}>{act.busy ? 'Sending…' : 'Request pickup'}</Button></div>
      </form>
      <Card>
        <h2>My pickup requests</h2>
        <Table>
          <TableHeader><TableRow><TableHead>No.</TableHead><TableHead>Date</TableHead><TableHead>Slot</TableHead><TableHead>Address</TableHead><TableHead className="r">Pcs</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {list.data?.map((p) => (
              <TableRow key={p.id}>
                <TableCell>{p.pickupNo}</TableCell><TableCell>{fmt.date(p.pickupDate)}</TableCell><TableCell>{p.timeSlot}</TableCell>
                <TableCell>{[p.address?.line1, p.address?.city].filter(Boolean).join(', ')}</TableCell><TableCell className="r">{p.pieces}</TableCell>
                <TableCell><Badge value={p.status} />{p.statusReason ? <span className="muted"> {p.statusReason}</span> : null}</TableCell>
              </TableRow>
            ))}
            {list.data && !list.data.length && <TableRow><TableCell colSpan={6} className="muted">No pickup requests yet.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </PortalShell>
  );
}
