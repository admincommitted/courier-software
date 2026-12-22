'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt, openFile } from '@/lib/api';
import { shortForm } from '@/lib/customs';

export default function CustomsBatch() {
  const { id } = useParams<{ id: string }>();
  const { data: b, error, reload, setData } = useApi<any>(`/customs/batches/${id}`);
  const [filing, setFiling] = useState(false);
  const [refs, setRefs] = useState<Record<string, string>>({});
  const [common, setCommon] = useState('');
  const act = useAction();
  if (!b) return <Shell title="Batch"><ErrorBox error={error} /></Shell>;
  const edit = can('customs:update');
  const counts = b.entries.reduce((m: Record<string, number>, e: any) => ({ ...m, [e.status]: (m[e.status] ?? 0) + 1 }), {});
  const total = b.entries.reduce((t: number, e: any) => t + Number(e.valueInr), 0);

  async function markFiled() {
    const body = { filedRef: common || undefined, refs: Object.entries(refs).filter(([, v]) => v.trim()).map(([awbNo, filedRef]) => ({ awbNo, filedRef: filedRef.trim() })) };
    const r = await act.run(() => api(`/customs/batches/${b.id}/filed`, { body }));
    if (r) { setData(r); setFiling(false); }
  }
  const outcome = (entryId: string, status: 'CLEARED' | 'HELD') => {
    const reason = status === 'HELD' ? window.prompt('What did customs ask for?') : undefined;
    if (status === 'HELD' && !reason) return;
    void act.run(async () => { await api(`/customs/entries/${entryId}/status`, { body: { status, reason } }); await reload(); });
  };

  return (
    <Shell title={b.batchNo}>
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Batch {b.batchNo}</h1>
        <Badge value={b.status} />
        <div className="spacer" />
        {can('customs:export') && <Button onClick={() => act.run(() => openFile(`/customs/batches/${b.id}/eccs.csv`, `${b.batchNo}-eccs.csv`))}>Download ECCS file</Button>}
        <Button onClick={() => act.run(() => openFile(`/customs/batches/${b.id}/print`))}>Print all {b.direction === 'EXPORT' ? 'CSBs' : 'CBEs'}</Button>
        {edit && b.status === 'READY' && <Button variant="primary" onClick={() => setFiling(!filing)}>Mark filed on ECCS</Button>}
      </div>
      <ErrorBox error={act.error} />
      <div className="grid4" style={{ marginBottom: 16 }}>
        <Card className="kpi"><span className="muted">{b.direction === 'EXPORT' ? 'Export · CSB' : 'Import · CBE'}</span><b style={{ fontSize: 16 }}>{b.port || 'Port not set'}</b></Card>
        <Card className="kpi"><span className="muted">MAWB / flight</span><b style={{ fontSize: 16 }}>{b.mawbNo || '–'} · {b.flightNo || '–'} {fmt.date(b.flightDate)}</b></Card>
        <Card className="kpi"><span className="muted">AWBs · value</span><b style={{ fontSize: 16 }}>{b.entries.length} · ₹ {fmt.money(total)}</b></Card>
        <Card className="kpi"><span className="muted">Customs result</span><b style={{ fontSize: 16 }}>{counts.CLEARED ?? 0} cleared · <span className={counts.HELD ? 'neg' : ''}>{counts.HELD ?? 0} held</span></b></Card>
      </div>
      {filing && (
        <Card style={{ background: '#f6fafc' }}>
          <h3 className="sec-title">Filed on ECCS</h3>
          <p className="muted" style={{ marginTop: 0 }}>Enter the CSB / CBE numbers ECCS gave. Leave an AWB blank to use the common number. After this the details are locked.</p>
          <Label style={{ maxWidth: 280 }}>Common number (optional)<Input value={common} onChange={(e) => setCommon(e.target.value)} /></Label>
          <div className="row" style={{ marginTop: 10 }}><div className="spacer" /><Button onClick={() => setFiling(false)}>Close</Button><Button variant="primary" disabled={act.busy} onClick={markFiled}>Save as filed</Button></div>
        </Card>
      )}
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Form</TableHead><TableHead>Customer</TableHead><TableHead>Consignee</TableHead><TableHead className="r">Pcs</TableHead><TableHead className="r">Wt</TableHead><TableHead className="r">Value ₹</TableHead><TableHead>{filing ? 'ECCS number' : 'ECCS ref'}</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {b.entries.map((e: any) => (
              <TableRow key={e.id}>
                <TableCell><Link href={`/customs/${e.shipment.awbNo}`}>{e.shipment.awbNo}</Link></TableCell>
                <TableCell>{shortForm(e.form)}</TableCell>
                <TableCell>{e.shipment.customer.code}</TableCell>
                <TableCell>{e.shipment.consignee?.company || e.shipment.consignee?.name}<div className="muted" style={{ fontSize: 12 }}>{e.shipment.destCity} {e.shipment.destCountry}</div></TableCell>
                <TableCell className="r">{e.shipment.pieces}</TableCell>
                <TableCell className="r">{Number(e.shipment.actualWeight)}</TableCell>
                <TableCell className="r">{fmt.money(e.valueInr)}</TableCell>
                <TableCell>{filing ? <Input value={refs[e.shipment.awbNo] ?? ''} onChange={(x) => setRefs({ ...refs, [e.shipment.awbNo]: x.target.value })} style={{ width: 130 }} /> : e.filedRef}</TableCell>
                <TableCell><Badge value={e.status} />{e.holdReason && <div className="muted" style={{ fontSize: 12 }}>{e.holdReason}</div>}</TableCell>
                <TableCell><div className="row" style={{ gap: 10 }}>
                  {edit && b.status === 'READY' && <Button variant="link" onClick={() => act.run(async () => setData(await api(`/customs/batches/${b.id}/entries/${e.id}`, { method: 'DELETE' })))}>Remove</Button>}
                  {edit && ['FILED', 'HELD'].includes(e.status) && <Button variant="link" onClick={() => outcome(e.id, 'CLEARED')}>Cleared</Button>}
                  {edit && e.status === 'FILED' && <Button variant="link" onClick={() => outcome(e.id, 'HELD')}>Hold</Button>}
                </div></TableCell>
              </TableRow>
            ))}
            {!b.entries.length && <TableRow><TableCell colSpan={10} className="muted">No AWBs left in this batch.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
