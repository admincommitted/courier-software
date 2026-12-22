'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

export default function Transfers() {
  const router = useRouter();
  const noFilter = { q: '', awbNo: '', status: '', fromHubId: '', toHubId: '', from: '', to: '' };
  const [flt, setFlt] = useState(noFilter);
  const [applied, setApplied] = useState(noFilter);
  const list = useApi<any[]>(`/transfers?${new URLSearchParams(Object.entries(applied).filter(([, v]) => v))}`);
  const incoming = useApi<any[]>('/transfers?incoming=true');
  const [showAwbs, setShowAwbs] = useState(false);
  const awbs = useApi<any[]>(showAwbs ? '/transfers/incoming-awbs' : null);
  const [scan, setScan] = useState('');
  const [last, setLast] = useState<any>(null);
  const scanAct = useAction();
  const fs = (k: keyof typeof noFilter) => (e: { target: { value: string } }) => setFlt({ ...flt, [k]: e.target.value });

  async function receive(e: FormEvent) {
    e.preventDefault();
    const r = await scanAct.run(() => api('/transfers/receive', { body: { awbNo: scan.trim() } }));
    setScan('');
    if (r) {
      setLast(r);
      await Promise.all([incoming.reload(), showAwbs ? awbs.reload() : null, list.reload()]);
    }
  }
  const hubs = useApi<any[]>('/hubs');
  const [f, setF] = useState({ fromHubId: '', toHubId: '', vehicleNo: '', driverName: '' });
  const act = useAction();

  async function create(e: FormEvent) {
    e.preventDefault();
    const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v));
    const r = await act.run(() => api('/transfers', { body }));
    if (r) router.push(`/transfers/${r.id}`);
  }

  const TransferTable = ({ rows }: { rows: any[] | null }) => (
    <Table className="dense">
      <TableHeader><TableRow><TableHead>Transfer</TableHead><TableHead>Created</TableHead><TableHead>From</TableHead><TableHead>To</TableHead><TableHead>Vehicle</TableHead><TableHead className="r">AWBs</TableHead><TableHead className="r">PCS</TableHead><TableHead className="r">Weight</TableHead><TableHead className="r">AWBs left</TableHead><TableHead className="r">PCS remaining</TableHead><TableHead>Dispatched</TableHead><TableHead>Received</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
      <TableBody>{rows?.map((t) => <TableRow key={t.id}><TableCell><Link href={`/transfers/${t.id}`}>{t.transferNo}</Link></TableCell><TableCell>{fmt.date(t.createdAt)}</TableCell><TableCell>{t.fromHub.code}</TableCell><TableCell>{t.toHub.code}</TableCell><TableCell>{t.vehicleNo}</TableCell><TableCell className="r">{t.awbCount}</TableCell><TableCell className="r">{t.pieces}</TableCell><TableCell className="r">{t.weight}</TableCell><TableCell className="r">{t.status === 'OPEN' ? '' : t.awbRemaining}</TableCell><TableCell className={`r${t.status === 'RECEIVED' && t.pcsRemaining ? ' neg' : ''}`}>{t.status === 'OPEN' ? '' : t.pcsRemaining}</TableCell><TableCell>{fmt.dateTime(t.dispatchedAt)}</TableCell><TableCell>{fmt.dateTime(t.receivedAt)}</TableCell><TableCell><Badge value={t.status} /></TableCell></TableRow>)}</TableBody>
    </Table>
  );

  return (
    <Shell title="Hub transfers">
      <h1>Hub-to-hub transfers</h1>
      <ErrorBox error={act.error || list.error} />
      {can('transfer:create') && (
        <form className="panel row" onSubmit={create}>
          <Label>From hub<NativeSelect value={f.fromHubId} onChange={(e) => setF({ ...f, fromHubId: e.target.value })} required><option value="">Select…</option>{hubs.data?.map((h) => <option key={h.id} value={h.id}>{h.code}</option>)}</NativeSelect></Label>
          <Label>To hub<NativeSelect value={f.toHubId} onChange={(e) => setF({ ...f, toHubId: e.target.value })} required><option value="">Select…</option>{hubs.data?.filter((h) => h.id !== f.fromHubId).map((h) => <option key={h.id} value={h.id}>{h.code}</option>)}</NativeSelect></Label>
          <Label>Vehicle<Input value={f.vehicleNo} onChange={(e) => setF({ ...f, vehicleNo: e.target.value.toUpperCase() })} style={{ width: 130 }} /></Label>
          <Label>Driver<Input value={f.driverName} onChange={(e) => setF({ ...f, driverName: e.target.value })} /></Label>
          <Button type="submit" variant="primary" disabled={act.busy}>New transfer</Button>
        </form>
      )}
      {!!incoming.data?.length && (
        <Card>
          <div className="row" style={{ marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>Incoming to my hub ({incoming.data.length})</h2>
            <div className="spacer" />
            {can('transfer:update') && (
              <form className="row" onSubmit={receive}>
                <Label>Receive scan (AWB / forwarding / reference)<Input value={scan} onChange={(e) => setScan(e.target.value)} required style={{ width: 220 }} /></Label>
                <Button type="submit" variant="primary" disabled={scanAct.busy}>Receive</Button>
              </form>
            )}
            <Button type="button" onClick={() => setShowAwbs(!showAwbs)}>{showAwbs ? 'Hide incoming AWBs' : 'Get all incoming AWBs'}</Button>
          </div>
          <ErrorBox error={scanAct.error} />
          {last && <p className="ok-msg" style={{ margin: '0 0 8px' }}>Received {last.awbNo} on {last.transferNo}{last.remaining ? ` · ${last.remaining} AWB(s) left` : ' · transfer complete'}</p>}
          <TransferTable rows={incoming.data} />
          {showAwbs && (
            <Table className="dense" style={{ marginTop: 10 }}>
              <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Forwarding</TableHead><TableHead>Customer</TableHead><TableHead>Dest.</TableHead><TableHead className="r">PCS</TableHead><TableHead className="r">Wt</TableHead><TableHead>Transfer</TableHead><TableHead>From</TableHead><TableHead>Dispatched</TableHead></TableRow></TableHeader>
              <TableBody>{awbs.data?.map((a) => <TableRow key={a.id}><TableCell><Link href={`/shipments/${a.awbNo}`}>{a.awbNo}</Link></TableCell><TableCell>{a.forwardingNo}</TableCell><TableCell>{a.customer.code}</TableCell><TableCell>{a.destCity} {a.destCountry}</TableCell><TableCell className="r">{a.pieces}</TableCell><TableCell className="r">{Number(a.actualWeight)}</TableCell><TableCell><Link href={`/transfers/${a.transfer.id}`}>{a.transfer.transferNo}</Link></TableCell><TableCell>{a.transfer.fromHub.code}</TableCell><TableCell>{fmt.dateTime(a.transfer.dispatchedAt)}</TableCell></TableRow>)}</TableBody>
            </Table>
          )}
        </Card>
      )}
      <Card>
        <h2>All transfers</h2>
        <form className="row" style={{ marginBottom: 10 }} onSubmit={(e) => { e.preventDefault(); setApplied(flt); }}>
          <Label>Search<Input placeholder="Transfer / vehicle / driver" value={flt.q} onChange={fs('q')} /></Label>
          <Label>AWB / parcel<Input value={flt.awbNo} onChange={fs('awbNo')} style={{ width: 130 }} /></Label>
          <Label>From hub<NativeSelect value={flt.fromHubId} onChange={fs('fromHubId')}><option value="">All</option>{hubs.data?.map((h) => <option key={h.id} value={h.id}>{h.code}</option>)}</NativeSelect></Label>
          <Label>To hub<NativeSelect value={flt.toHubId} onChange={fs('toHubId')}><option value="">All</option>{hubs.data?.map((h) => <option key={h.id} value={h.id}>{h.code}</option>)}</NativeSelect></Label>
          <Label>Status<NativeSelect value={flt.status} onChange={fs('status')}>{['', 'OPEN', 'DISPATCHED', 'RECEIVED'].map((x) => <option key={x} value={x}>{x || 'All'}</option>)}</NativeSelect></Label>
          <Label>From<Input type="date" value={flt.from} onChange={fs('from')} /></Label>
          <Label>To<Input type="date" value={flt.to} onChange={fs('to')} /></Label>
          <Button type="submit" variant="primary">Filter</Button>
          <Button type="button" onClick={() => { setFlt(noFilter); setApplied(noFilter); }}>Reset</Button>
        </form>
        <TransferTable rows={list.data} />
      </Card>
    </Shell>
  );
}
