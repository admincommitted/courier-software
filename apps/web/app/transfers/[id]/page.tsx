'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useRef, useState } from 'react';
import Shell from '@/components/Shell';
import { Alert, Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

export default function TransferPage() {
  const { id } = useParams<{ id: string }>();
  const { data: t, error, setData } = useApi<any>(`/transfers/${id}`);
  const [awbNo, setAwbNo] = useState('');
  const act = useAction();
  const ref = useRef<HTMLInputElement>(null);
  if (!t) return <Shell><ErrorBox error={error} /></Shell>;

  const edit = can('transfer:update');
  const mode = t.status === 'OPEN' ? 'scan' : t.status === 'DISPATCHED' ? 'receive' : null;
  const call = (path: string, body: unknown = {}) => act.run(async () => setData(await api(`/transfers/${t.id}${path}`, { body })));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await call(`/${mode}`, { awbNo: awbNo.trim() });
    setAwbNo('');
    ref.current?.focus();
  };
  const received = t.items.filter((i: any) => i.receivedAt).length;

  return (
    <Shell title={t.transferNo}>
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Transfer {t.transferNo}</h1>
        <Badge value={t.status} />
        <span className="muted">{t.fromHub.name} → {t.toHub.name} {t.vehicleNo ? `· ${t.vehicleNo}` : ''} {t.driverName ? `· ${t.driverName}` : ''}</span>
        <div className="spacer" />
        <Button onClick={() => window.print()}>Print</Button>
        {t.status === 'OPEN' && edit && <Button variant="primary" disabled={act.busy || !t.items.length} onClick={() => call('/dispatch')}>Dispatch</Button>}
        {t.status === 'DISPATCHED' && edit && received < t.items.length && <Button disabled={act.busy} onClick={() => { if (window.confirm(`Close with ${t.items.length - received} AWB(s) short?`)) void call('/close-short'); }}>Close with shortage</Button>}
      </div>
      <ErrorBox error={act.error} />
      {mode && edit && (
        <form className="panel row scan" onSubmit={submit}>
          <Label>{mode === 'scan' ? 'Scan AWB to load' : `Scan AWB to receive at ${t.toHub.code}`}<Input ref={ref} autoFocus value={awbNo} onChange={(e) => setAwbNo(e.target.value.toUpperCase())} required /></Label>
          <Button type="submit" variant="primary" disabled={act.busy}>{mode === 'scan' ? 'Add' : 'Receive'}</Button>
        </form>
      )}
      {t.remarks && <Alert>{t.remarks}</Alert>}
      <Card>
        <h2>{t.items.length} AWBs {t.status !== 'OPEN' && `· ${received} received`}</h2>
        <Table>
          <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Dest.</TableHead><TableHead className="r">Pcs</TableHead><TableHead className="r">Weight</TableHead><TableHead>Status</TableHead><TableHead>Received</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {t.items.map((i: any) => (
              <TableRow key={i.id}>
                <TableCell><Link href={`/shipments/${i.shipment.awbNo}`}>{i.shipment.awbNo}</Link></TableCell><TableCell>{i.shipment.destCountry}</TableCell>
                <TableCell className="r">{i.shipment.pieces}</TableCell><TableCell className="r">{Number(i.shipment.actualWeight)}</TableCell><TableCell><Badge value={i.shipment.status} /></TableCell>
                <TableCell>{i.receivedAt ? fmt.dateTime(i.receivedAt) : t.status === 'RECEIVED' ? <span style={{ color: 'var(--bad)' }}>Short</span> : ''}</TableCell>
                <TableCell>{t.status === 'OPEN' && edit && <Button variant="link" onClick={() => call('/remove', { awbNo: i.shipment.awbNo })}>Remove</Button>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
