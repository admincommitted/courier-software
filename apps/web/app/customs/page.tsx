'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, ButtonLink, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';
import { shortForm, TABS } from '@/lib/customs';
import { qs } from '@/lib/reports';

type Tab = (typeof TABS)[number]['key'];

export default function CustomsWorklist() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('pending');
  const [f, setF] = useState({ direction: '', q: '', from: '', to: '' });
  const list = useApi<{ counts: Record<Tab, number>; rows: any[] }>(`/customs/entries?${qs({ tab, ...f })}`);
  const [picked, setPicked] = useState<string[]>([]);
  const [batch, setBatch] = useState({ mawbNo: '', flightNo: '', flightDate: '', port: '' });
  const act = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const rows = list.data?.rows ?? [];
  const pickedRows = rows.filter((r) => picked.includes(r.awbNo));
  const dirs = [...new Set(pickedRows.map((r) => r.direction))];
  const canBatch = tab === 'ready' && can('customs:create');

  async function createBatch() {
    const b = await act.run(() => api('/customs/batches', { body: { direction: dirs[0], awbs: picked, ...Object.fromEntries(Object.entries(batch).filter(([, v]) => v)) } }));
    if (b) router.push(`/customs/batches/${(b as any).id}`);
  }

  return (
    <Shell title="Customs">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Customs · CSB / CBE</h1>
        <div className="spacer" />
        <ButtonLink href="/customs/batches">Filing batches</ButtonLink>
      </div>
      <ErrorBox error={act.error || list.error} />
      <div className="grid4" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', marginBottom: 14 }}>
        {TABS.map((t) => (
          <button key={t.key} className={`panel kpi ${tab === t.key ? 'kpi-on' : ''}`} style={{ textAlign: 'left', cursor: 'pointer', borderColor: tab === t.key ? '#18a7a0' : undefined }} onClick={() => { setTab(t.key); setPicked([]); }}>
            <span className="muted">{t.label}</span>
            <b className={t.key === 'held' && list.data?.counts.held ? 'neg' : ''}>{list.data?.counts[t.key] ?? '–'}</b>
          </button>
        ))}
      </div>
      <Card>
        <div className="row" style={{ marginBottom: 10 }}>
          <Input placeholder="AWB" value={f.q} onChange={set('q')} style={{ width: 160 }} />
          <NativeSelect value={f.direction} onChange={set('direction')}><option value="">Exports and imports</option><option value="EXPORT">Exports (CSB)</option><option value="IMPORT">Imports (CBE)</option></NativeSelect>
          <Label style={{ flexDirection: 'row', alignItems: 'center' }}>Booked from <Input type="date" value={f.from} onChange={set('from')} /></Label>
          <Label style={{ flexDirection: 'row', alignItems: 'center' }}>to <Input type="date" value={f.to} onChange={set('to')} /></Label>
        </div>
        {canBatch && picked.length > 0 && (
          <Card style={{ background: '#f6fafc', margin: '0 0 12px' }}>
            {dirs.length > 1 ? (
              <span className="neg">Pick only exports or only imports for one batch.</span>
            ) : (
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <b>{picked.length} AWB{picked.length > 1 ? 's' : ''} · new {dirs[0] === 'EXPORT' ? 'export' : 'import'} batch</b>
                <Label>MAWB no.<Input value={batch.mawbNo} onChange={(e) => setBatch({ ...batch, mawbNo: e.target.value })} /></Label>
                <Label>Flight no.<Input value={batch.flightNo} onChange={(e) => setBatch({ ...batch, flightNo: e.target.value })} style={{ width: 110 }} /></Label>
                <Label>Flight date<Input type="date" value={batch.flightDate} onChange={(e) => setBatch({ ...batch, flightDate: e.target.value })} /></Label>
                <Label>Port code<Input value={batch.port} placeholder="from settings" onChange={(e) => setBatch({ ...batch, port: e.target.value })} style={{ width: 120 }} /></Label>
                <div className="spacer" />
                <Button variant="primary" disabled={act.busy} onClick={createBatch}>Create batch</Button>
              </div>
            )}
          </Card>
        )}
        <Table>
          <TableHeader>
            <TableRow>
              {canBatch && <TableHead><Input type="checkbox" checked={rows.length > 0 && picked.length === rows.length} onChange={(e) => setPicked(e.target.checked ? rows.map((r) => r.awbNo) : [])} /></TableHead>}
              <TableHead>AWB</TableHead><TableHead>Booked</TableHead><TableHead>Customer</TableHead><TableHead>Route</TableHead><TableHead>Consignee</TableHead><TableHead>Type</TableHead><TableHead>Form</TableHead><TableHead className="r">Value ₹</TableHead><TableHead>Status</TableHead><TableHead>Batch / ref</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                {canBatch && <TableCell><Input type="checkbox" checked={picked.includes(r.awbNo)} onChange={(e) => setPicked(e.target.checked ? [...picked, r.awbNo] : picked.filter((a) => a !== r.awbNo))} /></TableCell>}
                <TableCell><Link href={`/customs/${r.awbNo}`}>{r.awbNo}</Link></TableCell>
                <TableCell>{fmt.date(r.bookingDate)}</TableCell>
                <TableCell>{r.customer.code}<div className="muted" style={{ fontSize: 12 }}>{r.customer.name}</div></TableCell>
                <TableCell>{r.originCountry} → {r.destCountry}<div className="muted" style={{ fontSize: 12 }}>{r.direction === 'EXPORT' ? 'Export' : 'Import'}</div></TableCell>
                <TableCell>{r.consigneeName}</TableCell>
                <TableCell>{r.docType}</TableCell>
                <TableCell>{r.customs ? shortForm(r.customs.form) : <span className="muted">not started</span>}</TableCell>
                <TableCell className="r">{r.customs ? fmt.money(r.customs.valueInr) : ''}</TableCell>
                <TableCell>{r.customs ? <Badge value={r.customs.status} /> : <Badge value="NEW" />}{r.customs?.holdReason && <div className="muted" style={{ fontSize: 12 }}>{r.customs.holdReason}</div>}</TableCell>
                <TableCell>{r.customs?.batch && <Link href={`/customs/batches/${r.customs.batch.id}`}>{r.customs.batch.batchNo}</Link>}{r.customs?.filedRef && <div className="muted" style={{ fontSize: 12 }}>{r.customs.filedRef}</div>}</TableCell>
              </TableRow>
            ))}
            {list.data && !rows.length && <TableRow><TableCell colSpan={11} className="muted">{tab === 'pending' ? 'Nothing to fill. Every international AWB has its customs details.' : 'No AWBs here.'}</TableCell></TableRow>}
          </TableBody>
        </Table>
        {rows.length >= 500 && <p className="muted">Showing the latest 500. Narrow the dates to see older ones.</p>}
      </Card>
    </Shell>
  );
}
