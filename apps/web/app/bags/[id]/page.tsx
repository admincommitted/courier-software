'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useRef, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can } from '@/lib/api';

export default function BagPage() {
  const { id } = useParams<{ id: string }>();
  const { data: bag, error, setData } = useApi<any>(`/bags/${id}`);
  const [awbNo, setAwbNo] = useState('');
  const act = useAction();
  const ref = useRef<HTMLInputElement>(null);

  if (!bag) return <Shell><ErrorBox error={error} /></Shell>;
  const editable = bag.status === 'OPEN' && can('manifest:update');

  async function scan(e: FormEvent) {
    e.preventDefault();
    const r = await act.run(() => api(`/bags/${bag.id}/scan`, { body: { awbNo: awbNo.trim() } }));
    if (r) setData(r);
    setAwbNo('');
    ref.current?.focus();
  }

  return (
    <Shell title={bag.bagNo}>
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Bag {bag.bagNo}</h1>
        <Badge value={bag.status} />
        <span className="muted">{bag.hub.name} → {bag.destination ?? '–'}</span>
        {bag.manifest && <Link href={`/manifests/${bag.manifest.id}`}>{bag.manifest.manifestNo}</Link>}
        <div className="spacer" />
        {editable && <Button variant="primary" disabled={act.busy || (!bag.shipments.length && !bag.parts?.length)} onClick={() => act.run(async () => setData(await api(`/bags/${bag.id}/close`, { body: {} })))}>Close bag</Button>}
      </div>
      <ErrorBox error={act.error} />
      {editable && (
        <form className="panel row scan" onSubmit={scan}>
          <Label>Scan AWB / split part no. into bag<Input ref={ref} autoFocus value={awbNo} onChange={(e) => setAwbNo(e.target.value.toUpperCase())} required /></Label>
          <Button type="submit" variant="primary" disabled={act.busy}>Add</Button>
        </form>
      )}
      <Card>
        <h2>{bag.shipments.length} AWBs{bag.parts?.length ? ` + ${bag.parts.length} split parts` : ''} {bag.weight ? `· ${Number(bag.weight)} kg` : ''}</h2>
        <Table>
          <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Dest.</TableHead><TableHead className="r">Pcs</TableHead><TableHead className="r">Actual</TableHead><TableHead className="r">Chg</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {bag.shipments.map((s: any) => (
              <TableRow key={s.id}>
                <TableCell><Link href={`/shipments/${s.awbNo}`}>{s.awbNo}</Link></TableCell><TableCell>{s.destCountry}</TableCell><TableCell className="r">{s.pieces}</TableCell>
                <TableCell className="r">{Number(s.actualWeight)}</TableCell><TableCell className="r">{Number(s.chargeableWeight)}</TableCell><TableCell><Badge value={s.status} /></TableCell>
                <TableCell>{editable && <Button variant="link" onClick={() => act.run(async () => setData(await api(`/bags/${bag.id}/remove`, { body: { awbNo: s.awbNo } })))}>Remove</Button>}</TableCell>
              </TableRow>
            ))}
            {bag.parts?.map((p: any) => (
              <TableRow key={p.id}>
                <TableCell><Link href={`/shipments/${p.shipment.awbNo}`}>{p.pcNo}</Link> <Badge value="">Split</Badge></TableCell><TableCell>{p.shipment.destCountry}</TableCell><TableCell className="r">{p.pieces}</TableCell>
                <TableCell className="r">{Number(p.weight)}</TableCell><TableCell className="r">{Number(p.weight)}</TableCell><TableCell><Badge value={p.shipment.status} /></TableCell>
                <TableCell>{editable && <Button variant="link" onClick={() => act.run(async () => setData(await api(`/bags/${bag.id}/remove`, { body: { awbNo: p.pcNo } })))}>Remove</Button>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
