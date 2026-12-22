'use client';

import { FormEvent, useRef, useState } from 'react';
import { Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

/** One customer handover manifest: its AWBs, and (for staff at the hub) the receive-by-scan box. */
export default function ManifestDetail({ m, staff, onChange, onClose }: { m: any; staff: boolean; onChange: (m: any) => void; onClose: () => void }) {
  const [awb, setAwb] = useState('');
  const [weight, setWeight] = useState('');
  const box = useRef<HTMLInputElement>(null);
  const act = useAction();
  const base = staff ? '/customer-manifests' : '/portal/manifests';
  const got = m.items.filter((i: any) => i.receivedAt).length;
  const live = m.status !== 'CANCELLED' && m.status !== 'RECEIVED';

  async function scan(e: FormEvent) {
    e.preventDefault();
    const r = await act.run(() => api(`/customer-manifests/${m.id}/receive`, { body: { awbNo: awb, weight: weight ? Number(weight) : undefined } }));
    if (r) { onChange(r); setAwb(''); setWeight(''); }
    box.current?.focus();
  }
  const run = (path: string) => async () => { const r = await act.run(() => api(path, { body: {} })); if (r) onChange(r); };

  return (
    <Card className="compact">
      <div className="row" style={{ marginBottom: 6 }}>
        <h2 style={{ margin: 0 }}>{m.manifestNo}</h2>
        <Badge value={m.status} />
        <span className="muted">{staff && `${m.customer.code} · ${m.customer.name} · `}{fmt.date(m.manifestDate)} · hub {m.hub?.code ?? '–'} · {m.bags} bags · {got}/{m.items.length} received</span>
        <div className="spacer" />
        {live && got === 0 && (staff ? can('transfer:update') : true) && <Button type="button" onClick={run(`${base}/${m.id}/cancel`)} disabled={act.busy}>Cancel manifest</Button>}
        <Button type="button" onClick={onClose}>Close</Button>
      </div>
      {staff && live && can('awb:inscan') && (
        <form className="row" onSubmit={scan} style={{ marginBottom: 8 }}>
          <Label>Scan AWB<Input ref={box} autoFocus value={awb} onChange={(e) => setAwb(e.target.value.toUpperCase())} required /></Label>
          <Label>Weight (kg, optional)<Input type="number" step="0.001" min="0" value={weight} onChange={(e) => setWeight(e.target.value)} /></Label>
          <Button variant="primary" type="submit" disabled={act.busy}>Receive</Button>
          <div className="spacer" />
          <Button type="button" onClick={run(`/customer-manifests/${m.id}/receive-all`)} disabled={act.busy}>Receive all remaining</Button>
        </form>
      )}
      <ErrorBox error={act.error} />
      <Table className="dense">
        <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Booked</TableHead><TableHead>Consignee</TableHead><TableHead>Destination</TableHead><TableHead>Service</TableHead><TableHead className="r">PCS</TableHead><TableHead className="r">Weight</TableHead><TableHead className="r">In-scan wt</TableHead><TableHead>Status</TableHead><TableHead>Received</TableHead></TableRow></TableHeader>
        <TableBody>
          {m.items.map((i: any) => (
            <TableRow key={i.id} className={i.receivedAt ? 'ok' : ''}>
              <TableCell>{i.shipment.awbNo}</TableCell><TableCell>{fmt.date(i.shipment.bookingDate)}</TableCell><TableCell>{i.shipment.consignee?.name}</TableCell><TableCell>{i.shipment.destCity} {i.shipment.destCountry}</TableCell><TableCell>{i.shipment.service?.code}</TableCell>
              <TableCell className="r">{i.shipment.pieces}</TableCell><TableCell className="r">{Number(i.shipment.actualWeight)}</TableCell><TableCell className="r">{i.shipment.inScanWeight ? Number(i.shipment.inScanWeight) : ''}</TableCell>
              <TableCell><Badge value={i.shipment.status} /></TableCell><TableCell>{i.receivedAt ? fmt.dateTime(i.receivedAt) : <span className="muted">pending</span>}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
