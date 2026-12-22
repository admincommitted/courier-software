'use client';

import { FormEvent, useState } from 'react';
import HistoryButton from '@/components/History';
import Shell from '@/components/Shell';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

type Slab = { fromWeight: string; toWeight: string; type: string; rate: string; step: string };
const XKEYS = ['productCode', 'originHubId', 'originZoneId', 'originStates', 'destStates', 'destCities', 'destPincodes', 'destHubCode', 'contractType', 'weightUnit', 'calcMethod', 'tatDays', 'airline', 'flightNo', 'incoterm', 'remarks', 'notes'] as const;
type X = Record<(typeof XKEYS)[number], string>;
const blankX: X = Object.fromEntries(XKEYS.map((k) => [k, k === 'weightUnit' ? 'KG' : ''])) as X;
const blank = { name: '', kind: 'CUSTOMER', customerId: '', vendorId: '', serviceId: '', destZoneId: '', basis: 'WEIGHT', minFreight: '0', fscPercent: '', effectiveFrom: new Date().toISOString().slice(0, 10), effectiveTo: '' };

export default function Contracts() {
  const list = useApi<any[]>('/rates/contracts');
  const customers = useApi<{ items: any[] }>('/customers?pageSize=500');
  const services = useApi<any[]>('/services');
  const zones = useApi<any[]>('/zones');
  const [f, setF] = useState(blank);
  const [editId, setEditId] = useState<string | null>(null);
  const [slabs, setSlabs] = useState<Slab[]>([{ fromWeight: '0', toWeight: '0.5', type: 'FLAT', rate: '', step: '0.5' }]);
  const [showForm, setShowForm] = useState(false);
  const [x, setX] = useState<X>(blankX);
  const hubs = useApi<any[]>('/hubs');
  const products = useApi<any[]>('/masters/product/options');
  const sx = (k: keyof X) => (e: { target: { value: string } }) => setX({ ...x, [k]: e.target.value });
  const act = useAction();

  async function edit(id: string) {
    const c = await act.run(() => api(`/rates/contracts/${id}`));
    if (!c) return;
    setEditId(id);
    setShowForm(true);
    setF({ name: c.name, kind: c.kind, customerId: c.customerId ?? '', vendorId: c.vendorId ?? '', serviceId: c.serviceId, destZoneId: c.destZoneId, basis: c.basis, minFreight: String(Number(c.minFreight)), fscPercent: c.fscPercent === null ? '' : String(Number(c.fscPercent)), effectiveFrom: c.effectiveFrom.slice(0, 10), effectiveTo: c.effectiveTo ? c.effectiveTo.slice(0, 10) : '' });
    setX(Object.fromEntries(XKEYS.map((k) => [k, c[k] === null || c[k] === undefined ? (k === 'weightUnit' ? 'KG' : '') : String(c[k])])) as X);
    setSlabs(c.slabs.map((s: any) => ({ fromWeight: String(Number(s.fromWeight)), toWeight: String(Number(s.toWeight)), type: s.type, rate: String(Number(s.rate)), step: String(Number(s.step)) })));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const service = services.data?.find((s) => s.id === f.serviceId);
    const body = {
      ...f,
      customerId: f.kind === 'CUSTOMER' && f.customerId ? f.customerId : null,
      vendorId: f.kind === 'VENDOR' ? service?.vendorId : null,
      minFreight: Number(f.minFreight || 0),
      fscPercent: f.fscPercent === '' ? null : Number(f.fscPercent),
      effectiveTo: f.effectiveTo || null,
      ...Object.fromEntries(XKEYS.map((k) => [k, x[k] === '' ? null : x[k]])),
      weightUnit: x.weightUnit || 'KG',
      tatDays: x.tatDays === '' ? null : Number(x.tatDays),
      slabs: slabs.map((s) => ({ fromWeight: +s.fromWeight, toWeight: +s.toWeight, type: s.type, rate: +s.rate, step: s.type === 'ADDITIONAL' ? +s.step : undefined })),
      charges: [],
    };
    const r = await act.run(() => (editId ? api(`/rates/contracts/${editId}`, { method: 'PATCH', body }) : api('/rates/contracts', { body })));
    if (r) {
      setShowForm(false);
      setEditId(null);
      setF(blank);
      setX(blankX);
      await list.reload();
    }
  }

  const setSlab = (i: number, k: keyof Slab, v: string) => setSlabs(slabs.map((s, j) => (j === i ? { ...s, [k]: v } : s)));
  const addSlab = () => {
    const last = slabs[slabs.length - 1];
    setSlabs([...slabs, { fromWeight: last?.toWeight ?? '0', toWeight: '', type: 'ADDITIONAL', rate: '', step: '0.5' }]);
  };

  return (
    <Shell title="Rate contracts">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Rate contracts</h1>
        <div className="spacer" />
        {can('contracts:create') && <Button variant="primary" onClick={() => { setShowForm(true); setEditId(null); setF(blank); setX(blankX); }}>New contract</Button>}
      </div>
      <ErrorBox error={act.error || list.error} />
      {showForm && (
        <form className="panel" onSubmit={save}>
          <h2>{editId ? 'Edit contract' : 'New contract'}</h2>
          <div className="grid4">
            <Label>Name<Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Label>
            <Label>Kind<NativeSelect value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} disabled={!!editId}><option value="CUSTOMER">Sale (customer)</option><option value="VENDOR">Purchase (vendor)</option></NativeSelect></Label>
            {f.kind === 'CUSTOMER' && <Label>Customer (blank = general tariff)<NativeSelect value={f.customerId} onChange={(e) => setF({ ...f, customerId: e.target.value })}><option value="">General tariff</option>{customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>}
            <Label>Service<NativeSelect value={f.serviceId} onChange={(e) => setF({ ...f, serviceId: e.target.value })} required><option value="">Select…</option>{services.data?.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}</NativeSelect></Label>
            <Label>Destination zone<NativeSelect value={f.destZoneId} onChange={(e) => setF({ ...f, destZoneId: e.target.value })} required><option value="">Select…</option>{zones.data?.map((z) => <option key={z.id} value={z.id}>{z.code} · {z.name}</option>)}</NativeSelect></Label>
            <Label>Basis<NativeSelect value={f.basis} onChange={(e) => setF({ ...f, basis: e.target.value })}><option value="WEIGHT">Weight-wise</option><option value="BOX">Box-wise</option></NativeSelect></Label>
            <Label>Minimum freight<Input type="number" min="0" step="0.01" value={f.minFreight} onChange={(e) => setF({ ...f, minFreight: e.target.value })} /></Label>
            <Label>FSC % (blank = vendor FSC)<Input type="number" min="0" step="0.01" value={f.fscPercent} onChange={(e) => setF({ ...f, fscPercent: e.target.value })} /></Label>
            <Label>Effective from<Input type="date" value={f.effectiveFrom} onChange={(e) => setF({ ...f, effectiveFrom: e.target.value })} required /></Label>
            <Label>Effective to<Input type="date" value={f.effectiveTo} onChange={(e) => setF({ ...f, effectiveTo: e.target.value })} /></Label>
            <Label>Contract type<NativeSelect value={x.contractType} onChange={sx('contractType')}><option value="">Normal</option><option value="SPECIAL">Special</option><option value="SPOT">Spot</option><option value="PROMO">Promo</option></NativeSelect></Label>
            <Label>Weight unit<NativeSelect value={x.weightUnit} onChange={sx('weightUnit')}><option value="KG">KG</option><option value="LB">LB</option></NativeSelect></Label>
            <Label>Calculation method<NativeSelect value={x.calcMethod} onChange={sx('calcMethod')}><option value="">Slab-wise</option><option value="PER_KG">Per kg</option><option value="FLAT">Flat</option><option value="BOX">Box-wise</option></NativeSelect></Label>
            <Label>TAT (days)<Input type="number" min={0} value={x.tatDays} onChange={sx('tatDays')} /></Label>
          </div>
          <h2 style={{ marginTop: 12 }}>Applies to (blank = any)</h2>
          <div className="grid4">
            <Label>Product<NativeSelect value={x.productCode} onChange={sx('productCode')}><option value="">Any</option>{(products.data ?? []).map((p: any) => <option key={p.id} value={p.code}>{p.code} · {p.name}</option>)}</NativeSelect></Label>
            <Label>Origin hub<NativeSelect value={x.originHubId} onChange={sx('originHubId')}><option value="">Any</option>{(hubs.data ?? []).map((h) => <option key={h.id} value={h.id}>{h.code}</option>)}</NativeSelect></Label>
            <Label>Origin zone<NativeSelect value={x.originZoneId} onChange={sx('originZoneId')}><option value="">Any</option>{zones.data?.map((z) => <option key={z.id} value={z.id}>{z.code}</option>)}</NativeSelect></Label>
            <Label>Origin states<Input placeholder="comma separated" value={x.originStates} onChange={sx('originStates')} /></Label>
            <Label>Destination states<Input placeholder="comma separated" value={x.destStates} onChange={sx('destStates')} /></Label>
            <Label>Destination cities<Input placeholder="comma separated" value={x.destCities} onChange={sx('destCities')} /></Label>
            <Label>Destination pincodes<Input placeholder="comma separated" value={x.destPincodes} onChange={sx('destPincodes')} /></Label>
            <Label>Destination hub code<Input value={x.destHubCode} onChange={sx('destHubCode')} /></Label>
          </div>
          {f.kind === 'CUSTOMER' && (
            <div className="grid4" style={{ marginTop: 8 }}>
              <Label>Airline<Input value={x.airline} onChange={sx('airline')} /></Label>
              <Label>Flight<Input value={x.flightNo} onChange={sx('flightNo')} /></Label>
              <Label>Incoterm<Input value={x.incoterm} onChange={(e) => setX({ ...x, incoterm: e.target.value.toUpperCase() })} /></Label>
              <Label>Notes<Input value={x.notes} onChange={sx('notes')} /></Label>
            </div>
          )}
          <Label style={{ marginTop: 8 }}>Remarks<Input value={x.remarks} onChange={sx('remarks')} /></Label>
          <h2 style={{ marginTop: 16 }}>Slabs</h2>
          <p className="muted">FLAT = fixed price in the slab · PER_KG = rate × weight · ADDITIONAL = price at slab start + rate for every step (e.g. 0.5 kg).</p>
          <Table>
            <TableHeader><TableRow><TableHead>Above (kg)</TableHead><TableHead>Up to (kg)</TableHead><TableHead>Type</TableHead><TableHead>Rate</TableHead><TableHead>Step (kg)</TableHead><TableHead></TableHead></TableRow></TableHeader>
            <TableBody>
              {slabs.map((s, i) => (
                <TableRow key={i}>
                  <TableCell><Input type="number" step="0.001" min="0" value={s.fromWeight} onChange={(e) => setSlab(i, 'fromWeight', e.target.value)} style={{ width: 90 }} required /></TableCell>
                  <TableCell><Input type="number" step="0.001" min="0" value={s.toWeight} onChange={(e) => setSlab(i, 'toWeight', e.target.value)} style={{ width: 90 }} required /></TableCell>
                  <TableCell><NativeSelect value={s.type} onChange={(e) => setSlab(i, 'type', e.target.value)}><option>FLAT</option><option>ADDITIONAL</option><option>PER_KG</option></NativeSelect></TableCell>
                  <TableCell><Input type="number" step="0.01" min="0" value={s.rate} onChange={(e) => setSlab(i, 'rate', e.target.value)} style={{ width: 110 }} required /></TableCell>
                  <TableCell>{s.type === 'ADDITIONAL' && <Input type="number" step="0.001" min="0.001" value={s.step} onChange={(e) => setSlab(i, 'step', e.target.value)} style={{ width: 80 }} />}</TableCell>
                  <TableCell>{slabs.length > 1 && <Button type="button" variant="link" onClick={() => setSlabs(slabs.filter((_, j) => j !== i))}>Remove</Button>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="row" style={{ marginTop: 10 }}>
            <Button type="button" onClick={addSlab}>Add slab</Button>
            <div className="spacer" />
            <Button type="button" onClick={() => setShowForm(false)}>Close</Button>
            <Button type="submit" variant="primary" disabled={act.busy}>Save contract</Button>
          </div>
        </form>
      )}
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Kind</TableHead><TableHead>Customer / vendor</TableHead><TableHead>Service</TableHead><TableHead>Zone</TableHead><TableHead>Basis</TableHead><TableHead className="r">Min freight</TableHead><TableHead>Effective</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {list.data?.map((c) => (
              <TableRow key={c.id}>
                <TableCell>{c.name}</TableCell><TableCell>{c.kind === 'CUSTOMER' ? 'Sale' : 'Purchase'}</TableCell>
                <TableCell>{c.customer?.name ?? c.vendor?.name ?? <span className="muted">General tariff</span>}</TableCell>
                <TableCell>{c.service.code}</TableCell><TableCell>{c.destZone.code}</TableCell><TableCell>{c.basis}</TableCell><TableCell className="r">{fmt.money(c.minFreight)}</TableCell>
                <TableCell>{fmt.date(c.effectiveFrom)}{c.effectiveTo ? ` – ${fmt.date(c.effectiveTo)}` : ' onwards'}</TableCell>
                <TableCell className="nowrap">{can('contracts:update') && <Button variant="link" onClick={() => edit(c.id)}>Edit</Button>}<HistoryButton entity="contract" id={c.id} title={`Contract ${c.name ?? ''}`} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
