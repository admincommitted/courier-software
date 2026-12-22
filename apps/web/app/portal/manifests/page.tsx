'use client';

import { FormEvent, useState } from 'react';
import ManifestDetail from '@/components/ManifestDetail';
import PortalShell from '@/components/PortalShell';
import { Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, fmt } from '@/lib/api';

/** Customer portal: hand over many AWBs in one manifest; the hub ticks them off as they arrive. */
export default function PortalManifests() {
  const list = useApi<any[]>('/portal/manifests');
  const avail = useApi<any[]>('/portal/manifests/available');
  const [pick, setPick] = useState<string[]>([]);
  const [bags, setBags] = useState('0');
  const [vehicleNo, setVehicleNo] = useState('');
  const [remarks, setRemarks] = useState('');
  const [open, setOpen] = useState<any | null>(null);
  const act = useAction();

  async function create(e: FormEvent) {
    e.preventDefault();
    const r: any = await act.run(() => api('/portal/manifests', { body: { awbNos: pick, bags: Number(bags || 0), vehicleNo: vehicleNo || null, remarks: remarks || null } }));
    if (r) { setPick([]); setOpen(r); await Promise.all([list.reload(), avail.reload()]); }
  }
  async function view(id: string) {
    const r = await act.run(() => api(`/portal/manifests/${id}`));
    if (r) setOpen(r);
  }

  return (
    <PortalShell title="Handover manifests">
      <h1>Handover manifests</h1>
      <p className="muted" style={{ marginTop: -6 }}>Giving us many parcels at once? Tick the AWBs, make one manifest, and hand over the printout with the parcels. You can see here when each AWB reaches our hub.</p>
      <ErrorBox error={act.error || list.error} />
      {open && <ManifestDetail key={open.id} m={open} staff={false} onChange={(m) => { setOpen(m); list.reload(); avail.reload(); }} onClose={() => setOpen(null)} />}
      <form className="panel compact" onSubmit={create}>
        <h2>New manifest</h2>
        <Table className="dense">
          <TableHeader><TableRow><TableHead><Input type="checkbox" checked={!!avail.data?.length && pick.length === avail.data.length} onChange={(e) => setPick(e.target.checked ? (avail.data ?? []).map((s) => s.awbNo) : [])} /></TableHead><TableHead>AWB</TableHead><TableHead>Booked</TableHead><TableHead>Reference</TableHead><TableHead>Consignee</TableHead><TableHead>Dest.</TableHead><TableHead className="r">PCS</TableHead><TableHead className="r">Weight (kg)</TableHead></TableRow></TableHeader>
          <TableBody>
            {avail.data?.length === 0 && <TableRow><TableCell colSpan={8} className="muted">All your booked AWBs are already on a manifest or at our hub.</TableCell></TableRow>}
            {avail.data?.map((s) => (
              <TableRow key={s.id} className={pick.includes(s.awbNo) ? 'sel' : ''}>
                <TableCell><Input type="checkbox" checked={pick.includes(s.awbNo)} onChange={(e) => setPick(e.target.checked ? [...pick, s.awbNo] : pick.filter((a) => a !== s.awbNo))} /></TableCell>
                <TableCell>{s.awbNo}</TableCell><TableCell>{fmt.date(s.bookingDate)}</TableCell><TableCell>{s.referenceNo}</TableCell><TableCell>{s.consignee?.name}</TableCell><TableCell>{s.destCountry}</TableCell><TableCell className="r">{s.pieces}</TableCell><TableCell className="r">{Number(s.actualWeight)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="row" style={{ marginTop: 8 }}>
          <Label>Bags<Input type="number" min="0" value={bags} onChange={(e) => setBags(e.target.value)} style={{ width: 80 }} /></Label>
          <Label>Vehicle no.<Input value={vehicleNo} onChange={(e) => setVehicleNo(e.target.value.toUpperCase())} /></Label>
          <Label>Remarks<Input value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Label>
          <div className="spacer" />
          <span className="muted">{pick.length} selected</span>
          <Button type="submit" variant="primary" disabled={act.busy || !pick.length}>Create manifest</Button>
        </div>
      </form>
      <Card className="compact">
        <h2>My manifests</h2>
        <Table className="dense">
          <TableHeader><TableRow><TableHead>Manifest no.</TableHead><TableHead>Date</TableHead><TableHead className="r">AWBs</TableHead><TableHead className="r">Parcels</TableHead><TableHead className="r">Weight</TableHead><TableHead className="r">Received</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {list.data?.length === 0 && <TableRow><TableCell colSpan={8} className="muted">No manifests yet.</TableCell></TableRow>}
            {list.data?.map((m) => (
              <TableRow key={m.id}><TableCell>{m.manifestNo}</TableCell><TableCell>{fmt.date(m.manifestDate)}</TableCell><TableCell className="r">{m.awbs}</TableCell><TableCell className="r">{m.parcels}</TableCell><TableCell className="r">{m.weight}</TableCell><TableCell className="r">{m.received}/{m.awbs}</TableCell><TableCell><Badge value={m.status} /></TableCell><TableCell><Button variant="link" onClick={() => view(m.id)}>Open</Button></TableCell></TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </PortalShell>
  );
}
