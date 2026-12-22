'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useRef, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt, openFile, upload } from '@/lib/api';

export default function DrsPage() {
  const { id } = useParams<{ id: string }>();
  const { data: d, error, setData } = useApi<any>(`/drs/${id}`);
  const [awbNo, setAwbNo] = useState('');
  const act = useAction();
  const ref = useRef<HTMLInputElement>(null);
  if (!d) return <Shell><ErrorBox error={error} /></Shell>;

  const manager = can('drs:create');
  const scan = async (e: FormEvent) => {
    e.preventDefault();
    const r = await act.run(() => api(`/drs/${d.id}/scan`, { body: { awbNo: awbNo.trim() } }));
    if (r) setData(r);
    setAwbNo('');
    ref.current?.focus();
  };
  const call = (path: string, body: unknown = {}) => act.run(async () => setData(await api(`/drs/${d.id}${path}`, { body })));
  const delivered = (it: any) => {
    const receiverName = window.prompt(`Received by (name) for ${it.shipment.awbNo}?`);
    if (!receiverName) return;
    const otp = it.otpRequired ? window.prompt(`Delivery OTP the receiver got for ${it.shipment.awbNo}?`) : undefined;
    if (it.otpRequired && !otp) return;
    if (it.codDue && !window.confirm(`COD of ₹ ${Number(it.codDue).toFixed(2)} received for ${it.shipment.awbNo}?`)) return;
    void call(`/items/${it.id}/result`, { result: 'DELIVERED', receiverName, ...(otp ? { otp: otp.trim() } : {}), ...(it.codDue ? { codCollected: true } : {}) });
  };
  const undelivered = (it: any) => {
    const reason = window.prompt(`Why was ${it.shipment.awbNo} not delivered?`);
    if (reason) void call(`/items/${it.id}/result`, { result: 'UNDELIVERED', reason });
  };
  const pod = (it: any, file?: File) => file && act.run(async () => setData(await upload(`/drs/${d.id}/items/${it.id}/pod`, file)));
  const done = d.items.filter((i: any) => i.result !== 'PENDING').length;

  return (
    <Shell title={d.drsNo}>
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>DRS {d.drsNo}</h1>
        <Badge value={d.status} />
        <span className="muted">{fmt.date(d.date)} · {d.hub.name} · {d.deliveryBoy.name} {d.vehicleNo ?? ''}</span>
        <div className="spacer" />
        <Button onClick={() => window.print()}>Print</Button>
        {d.status === 'OPEN' && manager && <Button variant="primary" disabled={act.busy || !d.items.length} onClick={() => call('/dispatch')}>Hand over (out for delivery)</Button>}
        {d.status === 'OUT' && can('drs:update') && <Button variant="primary" disabled={act.busy} onClick={() => call('/close')}>Close DRS</Button>}
      </div>
      <ErrorBox error={act.error} />
      {d.status === 'OPEN' && manager && (
        <form className="panel row scan" onSubmit={scan}>
          <Label>Scan AWB<Input ref={ref} autoFocus value={awbNo} onChange={(e) => setAwbNo(e.target.value.toUpperCase())} required /></Label>
          <Button type="submit" variant="primary" disabled={act.busy}>Add</Button>
        </form>
      )}
      <Card>
        <h2>{d.items.length} AWBs · {done} done</h2>
        <Table>
          <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Consignee</TableHead><TableHead>Address</TableHead><TableHead className="r">Pcs</TableHead><TableHead>Payment</TableHead><TableHead>Result</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {d.items.map((it: any) => {
              const c = it.shipment.consignee;
              return (
                <TableRow key={it.id}>
                  <TableCell><Link href={`/shipments/${it.shipment.awbNo}`}>{it.shipment.awbNo}</Link></TableCell>
                  <TableCell>{c.name}<br /><a href={`tel:${c.phone}`}>{c.phone}</a></TableCell>
                  <TableCell>{c.line1}, {c.city} {c.pincode ?? ''}</TableCell>
                  <TableCell className="r">{it.shipment.pieces}</TableCell>
                  <TableCell>{it.shipment.paymentMode}{it.shipment.paymentMode !== 'CREDIT' && <> · ₹ {fmt.money(it.shipment.taxableAmount)}</>}</TableCell>
                  <TableCell>
                    <Badge value={it.result} />
                    {it.receiverName && <div className="muted">{it.receiverName}{it.relation ? ` (${it.relation})` : ''}</div>}
                    {it.reason && <div className="muted">{it.reason}</div>}
                  </TableCell>
                  <TableCell>
                    {d.status === 'OPEN' && manager && <Button variant="link" onClick={() => call('/remove', { awbNo: it.shipment.awbNo })}>Remove</Button>}
                    {d.status === 'OUT' && it.result === 'PENDING' && can('drs:update') && (
                      <div className="row" style={{ gap: 6 }}>
                        <Button variant="primary" disabled={act.busy} onClick={() => delivered(it)}>Delivered</Button>
                        <Button variant="danger" disabled={act.busy} onClick={() => undelivered(it)}>Not delivered</Button>
                      </div>
                    )}
                    {it.result === 'DELIVERED' && (it.podPath
                      ? <Button variant="link" onClick={() => act.run(() => openFile(`/shipments/${it.shipment.id}/pod`))}>View POD</Button>
                      : can('drs:pod_upload') && <Label className="link" style={{ cursor: 'pointer', color: 'var(--brand)' }}>Upload POD<Input type="file" accept="image/jpeg,image/png,application/pdf" capture="environment" hidden onChange={(e) => pod(it, e.target.files?.[0])} /></Label>)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
