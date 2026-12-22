'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

const blank = () => ({
  vendorId: '', companyId: '', billNo: '', billDate: new Date().toISOString().slice(0, 10), periodFrom: '', periodTo: '', taxableAmount: '', gstAmount: '0', notes: '',
  dueDate: '', mawbNo: '', grossWeight: '', goodsDescription: '', jobNo: '', subAgent: '', shipperName: '', flightNo: '', portOfDeparture: '', portOfArrival: '',
});
type Item = { mawb: string; description: string; weight: string; unitRate: string; gstType: string; taxPercent: string };
const blankItem = (): Item => ({ mawb: '', description: '', weight: '', unitRate: '', gstType: 'IGST', taxPercent: '18' });
const itemAmt = (i: Item) => Math.round((Number(i.weight) || 0) * (Number(i.unitRate) || 0) * 100) / 100;
const itemTax = (i: Item) => (i.gstType === 'NONE' ? 0 : Math.round(itemAmt(i) * (Number(i.taxPercent) || 0)) / 100);

export default function VendorBills() {
  const router = useRouter();
  const noFilter = { ref: '', q: '', vendorId: '', status: '', from: '', to: '' };
  const [flt, setFlt] = useState(noFilter);
  const [applied, setApplied] = useState(noFilter);
  const list = useApi<any[]>(`/purchase-bills?${new URLSearchParams(Object.entries(applied).filter(([, v]) => v))}`);
  const fs = (k: keyof typeof noFilter) => (e: { target: { value: string } }) => setFlt({ ...flt, [k]: e.target.value });
  const vendors = useApi<any[]>('/vendors');
  const companies = useApi<any[]>(can('companies:view') ? '/companies' : null);
  const [f, setF] = useState(blank());
  const [csv, setCsv] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const setItem = (i: number, k: keyof Item, v: string) => setItems(items.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const sf = (k: keyof ReturnType<typeof blank>) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const act = useAction();

  async function save(e: FormEvent) {
    e.preventDefault();
    const body = {
      ...f, periodFrom: f.periodFrom || undefined, periodTo: f.periodTo || undefined, notes: f.notes || undefined,
      taxableAmount: Number(f.taxableAmount || 0), gstAmount: Number(f.gstAmount || 0), linesCsv: csv.trim() || undefined,
      ...Object.fromEntries(['dueDate', 'mawbNo', 'goodsDescription', 'jobNo', 'subAgent', 'shipperName', 'flightNo', 'portOfDeparture', 'portOfArrival'].map((k) => [k, (f as any)[k] || undefined])),
      grossWeight: f.grossWeight ? Number(f.grossWeight) : undefined,
      items: items.filter((i) => i.description.trim()).map((i) => ({ mawb: i.mawb || undefined, description: i.description, weight: Number(i.weight || 0), unitRate: Number(i.unitRate || 0), gstType: i.gstType, taxPercent: Number(i.taxPercent || 0) })),
    };
    const r = await act.run(() => api('/purchase-bills', { body }));
    if (r) router.push(`/purchase/${r.id}`);
  }

  return (
    <Shell title="Vendor bills">
      <h1>Vendor bills</h1>
      {can('purchase:create') && (
        <form className="panel" onSubmit={save}>
          <h2>Enter a vendor bill</h2>
          <div className="row">
            <Label>Vendor<NativeSelect value={f.vendorId} onChange={(e) => setF({ ...f, vendorId: e.target.value })} required><option value="">Select…</option>{vendors.data?.map((v) => <option key={v.id} value={v.id}>{v.code} · {v.name}</option>)}</NativeSelect></Label>
            <Label>Our company<NativeSelect value={f.companyId} onChange={(e) => setF({ ...f, companyId: e.target.value })} required><option value="">Select…</option>{companies.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Label>
            <Label>Vendor bill no.<Input value={f.billNo} onChange={(e) => setF({ ...f, billNo: e.target.value })} required /></Label>
            <Label>Bill date<Input type="date" value={f.billDate} onChange={(e) => setF({ ...f, billDate: e.target.value })} required /></Label>
            <Label>Period from<Input type="date" value={f.periodFrom} onChange={(e) => setF({ ...f, periodFrom: e.target.value })} /></Label>
            <Label>Period to<Input type="date" value={f.periodTo} onChange={(e) => setF({ ...f, periodTo: e.target.value })} /></Label>
            <Label>Due date<Input type="date" value={f.dueDate} onChange={sf('dueDate')} /></Label>
            {!items.length && <Label>Taxable<Input type="number" step="0.01" min="0" value={f.taxableAmount} onChange={(e) => setF({ ...f, taxableAmount: e.target.value })} required /></Label>}
            {!items.length && <Label>GST<Input type="number" step="0.01" min="0" value={f.gstAmount} onChange={(e) => setF({ ...f, gstAmount: e.target.value })} /></Label>}
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <Label>MAWB no.<Input value={f.mawbNo} onChange={sf('mawbNo')} style={{ width: 130 }} /></Label>
            <Label>Flight no.<Input value={f.flightNo} onChange={sf('flightNo')} style={{ width: 90 }} /></Label>
            <Label>Gross weight<Input type="number" step="0.001" min="0" value={f.grossWeight} onChange={sf('grossWeight')} style={{ width: 100 }} /></Label>
            <Label>Port of departure<Input value={f.portOfDeparture} onChange={sf('portOfDeparture')} style={{ width: 120 }} /></Label>
            <Label>Port of arrival<Input value={f.portOfArrival} onChange={sf('portOfArrival')} style={{ width: 120 }} /></Label>
            <Label>Job no.<Input value={f.jobNo} onChange={sf('jobNo')} style={{ width: 100 }} /></Label>
            <Label>Sub agent<Input value={f.subAgent} onChange={sf('subAgent')} style={{ width: 130 }} /></Label>
            <Label>Shipper name<Input value={f.shipperName} onChange={sf('shipperName')} style={{ width: 140 }} /></Label>
            <Label style={{ flex: 1, minWidth: 180 }}>Goods description<Input value={f.goodsDescription} onChange={sf('goodsDescription')} /></Label>
            <Label style={{ flex: 1, minWidth: 180 }}>Remark<Input value={f.notes} onChange={sf('notes')} /></Label>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <b>Items</b><span className="muted">optional: when added, taxable and GST come from these rows</span>
            <div className="spacer" /><Button type="button" onClick={() => setItems([...items, blankItem()])}>Add item</Button>
          </div>
          {items.length > 0 && (
            <Table style={{ marginTop: 6 }}>
              <TableHeader><TableRow><TableHead>Manifest MAWB</TableHead><TableHead>Description</TableHead><TableHead className="r">Weight</TableHead><TableHead className="r">Unit rate</TableHead><TableHead className="r">Rate</TableHead><TableHead>GST type</TableHead><TableHead className="r">Tax %</TableHead><TableHead className="r">IGST</TableHead><TableHead className="r">CGST</TableHead><TableHead className="r">SGST</TableHead><TableHead className="r">Total</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {items.map((i, n) => {
                  const amt = itemAmt(i), tax = itemTax(i);
                  return (
                    <TableRow key={n}>
                      <TableCell><Input value={i.mawb} onChange={(e) => setItem(n, 'mawb', e.target.value)} style={{ width: 110 }} /></TableCell>
                      <TableCell><Input value={i.description} onChange={(e) => setItem(n, 'description', e.target.value)} required style={{ width: 160 }} /></TableCell>
                      <TableCell className="r"><Input type="number" step="0.001" value={i.weight} onChange={(e) => setItem(n, 'weight', e.target.value)} style={{ width: 80 }} /></TableCell>
                      <TableCell className="r"><Input type="number" step="0.01" value={i.unitRate} onChange={(e) => setItem(n, 'unitRate', e.target.value)} style={{ width: 80 }} /></TableCell>
                      <TableCell className="r">{fmt.money(amt)}</TableCell>
                      <TableCell><NativeSelect value={i.gstType} onChange={(e) => setItem(n, 'gstType', e.target.value)}><option value="IGST">IGST</option><option value="CGST_SGST">CGST + SGST</option><option value="NONE">No GST</option></NativeSelect></TableCell>
                      <TableCell className="r"><Input type="number" value={i.taxPercent} onChange={(e) => setItem(n, 'taxPercent', e.target.value)} style={{ width: 55 }} /></TableCell>
                      <TableCell className="r">{i.gstType === 'IGST' ? fmt.money(tax) : '–'}</TableCell>
                      <TableCell className="r">{i.gstType === 'CGST_SGST' ? fmt.money(tax / 2) : '–'}</TableCell>
                      <TableCell className="r">{i.gstType === 'CGST_SGST' ? fmt.money(tax / 2) : '–'}</TableCell>
                      <TableCell className="r">{fmt.money(amt + tax)}</TableCell>
                      <TableCell><Button type="button" variant="link" onClick={() => setItems(items.filter((_, j) => j !== n))}>Remove</Button></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          <Label style={{ marginTop: 12 }}>
            AWB-wise lines for reconciliation (optional). Paste CSV with columns awb, weight, amount, or pick the vendor&apos;s file.
            <Textarea rows={5} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={'awb,weight,amount\nCC00000012,2.5,1850\n7781401232121,1,950'} style={{ fontFamily: 'monospace' }} />
          </Label>
          <Input type="file" accept=".csv,text/csv" onChange={async (e) => { const file = e.target.files?.[0]; if (file) setCsv(await file.text()); }} />
          <ErrorBox error={act.error} />
          <div className="row" style={{ marginTop: 12 }}><Button type="submit" variant="primary" disabled={act.busy}>Save and reconcile</Button></div>
        </form>
      )}
      <Card>
        <ErrorBox error={list.error} />
        <form className="row" style={{ marginBottom: 10 }} onSubmit={(e) => { e.preventDefault(); setApplied(flt); }}>
          <Label>AWB / forwarding / ref no.<Input value={flt.ref} onChange={fs('ref')} style={{ width: 170 }} /></Label>
          <Label>Bill / MAWB / job no.<Input value={flt.q} onChange={fs('q')} style={{ width: 140 }} /></Label>
          <Label>Vendor<NativeSelect value={flt.vendorId} onChange={fs('vendorId')}><option value="">All</option>{vendors.data?.map((v) => <option key={v.id} value={v.id}>{v.code}</option>)}</NativeSelect></Label>
          <Label>Status<NativeSelect value={flt.status} onChange={fs('status')}><option value="">All</option><option value="ACTIVE">Active</option><option value="CANCELLED">Cancelled</option></NativeSelect></Label>
          <Label>From<Input type="date" value={flt.from} onChange={fs('from')} /></Label>
          <Label>To<Input type="date" value={flt.to} onChange={fs('to')} /></Label>
          <Button type="submit" variant="primary">Search</Button>
          <Button type="button" onClick={() => { setFlt(noFilter); setApplied(noFilter); }}>Reset</Button>
        </form>
        <Table>
          <TableHeader><TableRow><TableHead>Bill no.</TableHead><TableHead>Vendor</TableHead><TableHead>Date</TableHead><TableHead>Period</TableHead><TableHead>MAWB</TableHead><TableHead>Ports</TableHead><TableHead>Job no.</TableHead><TableHead className="r">Lines</TableHead><TableHead className="r">Missing AWB</TableHead><TableHead className="r">Taxable</TableHead><TableHead className="r">Total</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {list.data?.map((b) => (
              <TableRow key={b.id}>
                <TableCell><Link href={`/purchase/${b.id}`}>{b.billNo}</Link></TableCell><TableCell>{b.vendor.name}</TableCell><TableCell>{fmt.date(b.billDate)}</TableCell>
                <TableCell>{b.periodFrom ? `${fmt.date(b.periodFrom)} – ${fmt.date(b.periodTo)}` : '–'}</TableCell>
                <TableCell>{b.mawbNo ?? ''}</TableCell><TableCell>{[b.portOfDeparture, b.portOfArrival].filter(Boolean).join(' → ')}</TableCell><TableCell>{b.jobNo ?? ''}</TableCell><TableCell className="r">{b._count.lines}</TableCell><TableCell className={`r${b.missingAwbs ? ' neg' : ''}`}>{b.missingAwbs || ''}</TableCell>
                <TableCell className="r">{fmt.money(b.taxableAmount)}</TableCell><TableCell className="r">{fmt.money(b.total)}</TableCell><TableCell><Badge value={b.status} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
