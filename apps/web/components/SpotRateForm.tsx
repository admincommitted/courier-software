'use client';

import { FormEvent, useState } from 'react';
import { Button, Input, Label, NativeSelect } from '@/components/ui';

type Dim = { length: string; breadth: string; height: string; count: string };
const emptyDim = (): Dim => ({ length: '', breadth: '', height: '', count: '1' });

/** New spot rate request (ITD Spot Rate Requests add form). Used by staff and the customer portal. */
export default function SpotRateForm({ customers, services, onSubmit, busy }: {
  customers?: { id: string; code: string; name: string }[];
  services?: { id: string; code: string; name: string }[];
  onSubmit: (body: Record<string, unknown>) => Promise<boolean>;
  busy?: boolean;
}) {
  const blank = { customerId: '', serviceId: '', destCountry: '', destPincode: '', destCity: '', destState: '', docType: 'NDOX', pieces: '1', actualWeight: '', requiredTotal: '', remarks: '' };
  const [f, setF] = useState(blank);
  const [dims, setDims] = useState<Dim[]>([emptyDim()]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await onSubmit({
      ...(customers ? { customerId: f.customerId } : {}),
      serviceId: f.serviceId || undefined, destCountry: f.destCountry, destPincode: f.destPincode, destCity: f.destCity, destState: f.destState, docType: f.docType,
      pieces: Number(f.pieces), actualWeight: Number(f.actualWeight), requiredTotal: f.requiredTotal ? Number(f.requiredTotal) : undefined, remarks: f.remarks,
      dimensions: dims.filter((d) => d.length && d.breadth && d.height).map((d) => ({ length: Number(d.length), breadth: Number(d.breadth), height: Number(d.height), count: Number(d.count || 1) })),
    });
    if (ok) { setF(blank); setDims([emptyDim()]); }
  };
  return (
    <form className="panel" onSubmit={submit}>
      <h2>New spot rate request</h2>
      <div className="row compact-fields">
        {customers && <Label style={{ minWidth: 240 }}>Customer<NativeSelect value={f.customerId} onChange={set('customerId')} required><option value="">Select…</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>}
        {services && <Label>Service<NativeSelect value={f.serviceId} onChange={set('serviceId')}><option value="">Any</option>{services.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}</NativeSelect></Label>}
        <Label>Country<Input value={f.destCountry} onChange={(e) => setF({ ...f, destCountry: e.target.value.toUpperCase() })} maxLength={2} required placeholder="US" style={{ width: 70 }} /></Label>
        <Label>Pincode<Input value={f.destPincode} onChange={set('destPincode')} style={{ width: 100 }} /></Label>
        <Label>City<Input value={f.destCity} onChange={set('destCity')} /></Label>
        <Label>State<Input value={f.destState} onChange={set('destState')} /></Label>
        <Label>Type<NativeSelect value={f.docType} onChange={set('docType')}><option value="NDOX">Non-document</option><option value="DOX">Document</option></NativeSelect></Label>
        <Label>PCS<Input type="number" min={1} value={f.pieces} onChange={set('pieces')} required style={{ width: 70 }} /></Label>
        <Label>Total actual wt (kg)<Input type="number" step="0.001" min={0.001} value={f.actualWeight} onChange={set('actualWeight')} required style={{ width: 110 }} /></Label>
        <Label>Required total rate<Input type="number" step="0.01" min={0} value={f.requiredTotal} onChange={set('requiredTotal')} style={{ width: 120 }} /></Label>
      </div>
      <div className="row" style={{ marginTop: 8, alignItems: 'center' }}>
        <b style={{ fontSize: 13 }}>Dimensions (cm)</b>
        {dims.map((d, i) => (
          <span key={i} className="dim-row">
            {(['length', 'breadth', 'height'] as const).map((k) => <Input key={k} type="number" min={1} placeholder={k[0].toUpperCase()} value={d[k]} onChange={(e) => setDims(dims.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} />)}
            <Input type="number" min={1} title="Count" value={d.count} onChange={(e) => setDims(dims.map((x, j) => (j === i ? { ...x, count: e.target.value } : x)))} />
            {dims.length > 1 && <Button type="button" variant="link" onClick={() => setDims(dims.filter((_, j) => j !== i))}>✕</Button>}
          </span>
        ))}
        <Button type="button" variant="link" onClick={() => setDims([...dims, emptyDim()])}>+ Add line</Button>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <Label style={{ flex: 1 }}>Remarks<Input value={f.remarks} onChange={set('remarks')} maxLength={500} /></Label>
        <Button variant="primary" type="submit" disabled={busy}>Send request</Button>
      </div>
    </form>
  );
}
