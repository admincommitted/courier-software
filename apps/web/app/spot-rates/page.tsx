'use client';

import Link from 'next/link';
import { useState } from 'react';
import Shell from '@/components/Shell';
import SpotRateForm from '@/components/SpotRateForm';
import { Badge, Button, ButtonLink, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';
import { qs } from '@/lib/reports';

const STATUSES = ['REQUESTED', 'QUOTED', 'ACCEPTED', 'REJECTED', 'USED', 'CANCELLED'];

/** Spot rate total the same way the API works it out (freight/kg x chg wt, FSC on freight, GST on all). */
const totals = (chg: number, q: { freightPerKg: string; fscPercent: string; gstPercent: string; otherCharges: string }) => {
  const freight = Number(q.freightPerKg || 0) * chg;
  const fsc = (freight * Number(q.fscPercent || 0)) / 100;
  const sub = freight + fsc + Number(q.otherCharges || 0);
  return { freight, fsc, sub, gst: (sub * Number(q.gstPercent || 0)) / 100, total: sub * (1 + Number(q.gstPercent || 0) / 100) };
};

/** ITD AWB Entries > Spot Rate Requests. */
export default function SpotRates() {
  const [filter, setFilter] = useState({ status: '', customerId: '', requestNo: '' });
  const list = useApi<any[]>(`/spot-rates?${qs(filter)}`);
  const customers = useApi<{ items: any[] }>('/customers?pageSize=500');
  const services = useApi<any[]>('/services');
  const act = useAction();
  const [open, setOpen] = useState<any | null>(null);
  const [q, setQ] = useState({ freightPerKg: '', fscPercent: '0', gstPercent: '18', otherCharges: '0', purchaseTotal: '', validTill: '', quoteNote: '' });
  const [showNew, setShowNew] = useState(false);
  const quoting = can('contracts:update');
  const cost = can('awb.vendor:view');

  const pick = (r: any) => {
    setOpen(r);
    setQ({ freightPerKg: r.freightPerKg ?? '', fscPercent: r.fscPercent ?? '0', gstPercent: r.gstPercent ?? '18', otherCharges: r.otherCharges ?? '0', purchaseTotal: r.purchaseTotal ?? '', validTill: r.validTill ? String(r.validTill).slice(0, 10) : '', quoteNote: r.quoteNote ?? '' });
  };
  const after = async (r: any) => { if (r) { await list.reload(); setOpen({ ...open, ...r }); } };
  const t = open ? totals(Number(open.chargeableWeight), q) : null;

  return (
    <Shell title="Spot rate requests">
      <h1>Spot rate requests</h1>
      <ErrorBox error={list.error || act.error} />
      <Card className="row compact">
        <Label>Status<NativeSelect value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}><option value="">All</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</NativeSelect></Label>
        <Label style={{ minWidth: 240 }}>Customer<NativeSelect value={filter.customerId} onChange={(e) => setFilter({ ...filter, customerId: e.target.value })}><option value="">All</option>{customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>
        <Label>Request no.<Input value={filter.requestNo} onChange={(e) => setFilter({ ...filter, requestNo: e.target.value })} style={{ width: 120 }} /></Label>
        <div className="spacer" />
        {can('awb:create') && <Button variant="primary" onClick={() => setShowNew(!showNew)}>{showNew ? 'Close form' : '+ New request'}</Button>}
      </Card>
      {showNew && (
        <SpotRateForm customers={customers.data?.items} services={services.data ?? []} busy={act.busy}
          onSubmit={async (body) => { const r = await act.run(() => api<any>('/spot-rates', { body })); if (r) { setShowNew(false); await list.reload(); pick(r); } return !!r; }} />
      )}
      <div className="fr" style={{ gridTemplateColumns: open ? '1fr 420px' : '1fr' }}>
        <Card style={{ minWidth: 0 }}>
          <div className="table-scroll">
            <Table className="dense">
              <TableHeader><TableRow><TableHead>Request no.</TableHead><TableHead>Customer</TableHead><TableHead>To</TableHead><TableHead>Service</TableHead><TableHead className="r">PCS</TableHead><TableHead className="r">Act. wt</TableHead><TableHead className="r">Chg. wt</TableHead><TableHead className="r">Asked</TableHead><TableHead className="r">Quoted (incl. GST)</TableHead><TableHead>Status</TableHead><TableHead>AWB</TableHead><TableHead>Created</TableHead></TableRow></TableHeader>
              <TableBody>
                {list.data?.map((r) => (
                  <TableRow key={r.id} className={open?.id === r.id ? 'sel' : ''} onClick={() => pick(r)} style={{ cursor: 'pointer' }}>
                    <TableCell><b>{r.requestNo}</b></TableCell><TableCell>{r.customer?.code} · {r.customer?.name}</TableCell><TableCell>{[r.destCity, r.destPincode, r.destCountry].filter(Boolean).join(', ')}</TableCell><TableCell>{r.serviceCode ?? 'Any'}</TableCell>
                    <TableCell className="r">{r.pieces}</TableCell><TableCell className="r">{Number(r.actualWeight)}</TableCell><TableCell className="r">{Number(r.chargeableWeight)}</TableCell>
                    <TableCell className="r">{r.requiredTotal ? fmt.money(r.requiredTotal) : ''}</TableCell><TableCell className="r">{r.quotedTotal ? fmt.money(r.quotedTotal) : ''}</TableCell>
                    <TableCell><Badge value={r.status} /></TableCell><TableCell>{r.awbNo ? <Link href={`/shipments/${r.shipmentId}`}>{r.awbNo}</Link> : ''}</TableCell><TableCell>{fmt.dateTime(r.createdAt)}</TableCell>
                  </TableRow>
                ))}
                {list.data && !list.data.length && <TableRow><TableCell colSpan={12} className="muted">No spot rate requests.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </Card>
        {open && t && (
          <Card>
            <div className="row"><h2 style={{ margin: 0 }}>{open.requestNo}</h2><Badge value={open.status} /><div className="spacer" /><Button variant="link" onClick={() => setOpen(null)}>Close</Button></div>
            <div className="sum-line"><span>Chargeable <b>{Number(open.chargeableWeight)} kg</b></span><span>Volumetric <b>{Number(open.volumetricWeight)} kg</b></span>{open.requiredTotal && <span>Customer asked <b>₹ {fmt.money(open.requiredTotal)}</b></span>}</div>
            {!!open.dimensions?.length && <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Dims: {open.dimensions.map((d: any) => `${d.length}×${d.breadth}×${d.height}${d.count > 1 ? ` ×${d.count}` : ''}`).join(', ')}</div>}
            {open.remarks && <div style={{ fontSize: 13, marginTop: 4 }}>“{open.remarks}”</div>}
            <form className="quote-box" onSubmit={async (e) => { e.preventDefault(); await after(await act.run(() => api(`/spot-rates/${open.id}/quote`, { body: { ...q, purchaseTotal: q.purchaseTotal || undefined, validTill: q.validTill || undefined, quoteNote: q.quoteNote || undefined } }))); }}>
              <div className="row">
                <Label>Freight / kg<Input type="number" step="0.01" min={0} value={q.freightPerKg} onChange={(e) => setQ({ ...q, freightPerKg: e.target.value })} required disabled={!quoting} /></Label>
                <Label>FSC %<Input type="number" step="0.01" min={0} value={q.fscPercent} onChange={(e) => setQ({ ...q, fscPercent: e.target.value })} disabled={!quoting} /></Label>
                <Label>GST %<Input type="number" step="0.01" min={0} value={q.gstPercent} onChange={(e) => setQ({ ...q, gstPercent: e.target.value })} disabled={!quoting} /></Label>
                <Label>Other charges<Input type="number" step="0.01" min={0} value={q.otherCharges} onChange={(e) => setQ({ ...q, otherCharges: e.target.value })} disabled={!quoting} /></Label>
                {cost && <Label>Purchase total<Input type="number" step="0.01" min={0} value={q.purchaseTotal} onChange={(e) => setQ({ ...q, purchaseTotal: e.target.value })} disabled={!quoting} /></Label>}
                <Label>Valid till<Input type="date" value={q.validTill} onChange={(e) => setQ({ ...q, validTill: e.target.value })} disabled={!quoting} style={{ width: 140 }} /></Label>
              </div>
              <Label style={{ display: 'block', marginTop: 6 }}>Note to customer<Input value={q.quoteNote} onChange={(e) => setQ({ ...q, quoteNote: e.target.value })} disabled={!quoting} style={{ width: '100%' }} /></Label>
              <div className="sum-line">
                <span>Freight <b>{fmt.money(t.freight)}</b></span><span>FSC <b>{fmt.money(t.fsc)}</b></span><span>Sub total <b>{fmt.money(t.sub)}</b></span><span>GST <b>{fmt.money(t.gst)}</b></span><span>Total <b>₹ {fmt.money(t.total)}</b></span>
                {cost && q.purchaseTotal && <span>Margin <b className={t.sub - Number(q.purchaseTotal) < 0 ? 'neg' : ''}>{fmt.money(t.sub - Number(q.purchaseTotal))}</b></span>}
              </div>
              {quoting && ['REQUESTED', 'QUOTED', 'REJECTED'].includes(open.status) && <Button type="submit" variant="primary" style={{ marginTop: 8 }} disabled={act.busy}>{open.status === 'REQUESTED' ? 'Send quote' : 'Re-quote'}</Button>}
            </form>
            <div className="row" style={{ marginTop: 10 }}>
              {open.status === 'QUOTED' && can('awb:create') && <><Button onClick={async () => after(await act.run(() => api(`/spot-rates/${open.id}/accept`, { method: 'POST' })))}>Customer accepted</Button><Button onClick={async () => after(await act.run(() => api(`/spot-rates/${open.id}/reject`, { method: 'POST' })))}>Customer rejected</Button></>}
              {open.status === 'ACCEPTED' && can('awb:create') && <ButtonLink variant="primary" href={`/shipments/new?spot=${open.requestNo}`}>Book AWB at this rate →</ButtonLink>}
              <div className="spacer" />
              {!['USED', 'CANCELLED'].includes(open.status) && can('awb:update') && <Button variant="danger" onClick={async () => after(await act.run(() => api(`/spot-rates/${open.id}/cancel`, { method: 'POST' })))}>Cancel request</Button>}
            </div>
          </Card>
        )}
      </div>
    </Shell>
  );
}
