'use client';

import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

export default function RateCalculator() {
  const customers = useApi<{ items: any[] }>('/customers?pageSize=500');
  const [f, setF] = useState({ customerId: '', destCountry: '', docType: 'NDOX', weight: '', l: '', b: '', h: '' });
  const [quotes, setQuotes] = useState<any[] | null>(null);
  const [vendorRows, setVendorRows] = useState<any[] | null>(null);
  const [mode, setMode] = useState<'customer' | 'vendor'>('customer');
  const act = useAction();
  const vendorView = can('awb.vendor:view');

  async function submit(e: FormEvent) {
    e.preventDefault();
    const boxes = f.l && f.b && f.h ? [{ length: +f.l, breadth: +f.b, height: +f.h, weight: +f.weight || 0 }] : [];
    const common = { destCountry: f.destCountry, docType: f.docType, actualWeight: f.weight ? +f.weight : undefined, boxes };
    if (mode === 'vendor') {
      const r = await act.run(() => api('/rates/vendor-compare', { body: common }));
      if (r) setVendorRows(r);
      return;
    }
    const r = await act.run(() => api('/rates/quote', { body: { customerId: f.customerId, ...common } }));
    if (r) setQuotes(r);
  }

  return (
    <Shell title="Rate calculator">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Rate calculator</h1>
        <div className="spacer" />
        {vendorView && (
          <div className="seg">
            <Button type="button" className={mode === 'customer' ? 'on' : ''} onClick={() => setMode('customer')}>Customer rates</Button>
            <Button type="button" className={mode === 'vendor' ? 'on' : ''} onClick={() => setMode('vendor')}>Vendor rates side by side</Button>
          </div>
        )}
      </div>
      <form className="panel row" onSubmit={submit}>
        {mode === 'customer' && <Label>Customer<NativeSelect value={f.customerId} onChange={(e) => setF({ ...f, customerId: e.target.value })} required><option value="">Select…</option>{customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>}
        <Label>Destination country<Input value={f.destCountry} maxLength={2} minLength={2} required onChange={(e) => setF({ ...f, destCountry: e.target.value.toUpperCase() })} style={{ width: 80 }} placeholder="AU" /></Label>
        <Label>Type<NativeSelect value={f.docType} onChange={(e) => setF({ ...f, docType: e.target.value })}><option value="NDOX">Non-doc</option><option value="DOX">Document</option></NativeSelect></Label>
        <Label>Weight (kg)<Input type="number" step="0.01" min="0" value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })} style={{ width: 100 }} /></Label>
        <Label>L × B × H (cm, optional)
          <span className="row" style={{ gap: 4 }}>
            {(['l', 'b', 'h'] as const).map((k) => <Input key={k} type="number" min="0" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} style={{ width: 70 }} />)}
          </span>
        </Label>
        <Button type="submit" variant="primary" disabled={act.busy}>Get rates</Button>
      </form>
      <ErrorBox error={act.error} />
      {mode === 'vendor' && vendorRows && (
        <Card>
          <Table className="dense">
            <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Vendor</TableHead><TableHead>Service</TableHead><TableHead className="r">Chg Wt</TableHead><TableHead className="r">Freight</TableHead><TableHead className="r">FSC %</TableHead><TableHead className="r">FSC</TableHead><TableHead className="r">Other</TableHead><TableHead className="r">Total (excl. GST)</TableHead><TableHead className="r">Per kg</TableHead><TableHead className="r">vs cheapest</TableHead></TableRow></TableHeader>
            <TableBody>
              {vendorRows.map((r, i) => {
                const best = Number(vendorRows.find((x) => x.total)?.total ?? 0);
                return (
                  <TableRow key={r.contractId} className={i === 0 && r.total ? 'ok' : ''}>
                    <TableCell>{i + 1}</TableCell><TableCell>{r.vendor.code} <span className="muted">{r.vendor.name}</span></TableCell><TableCell>{r.serviceCode}</TableCell><TableCell className="r">{Number(r.chargeableWeight)}</TableCell>
                    {r.total ? (
                      <><TableCell className="r">{fmt.money(r.freight)}</TableCell><TableCell className="r">{Number(r.fscPercent)}</TableCell><TableCell className="r">{fmt.money(r.fuelSurcharge)}</TableCell><TableCell className="r">{fmt.money(r.otherCharges)}</TableCell><TableCell className="r"><b>{fmt.money(r.total)}</b></TableCell><TableCell className="r">{fmt.money(r.perKg)}</TableCell><TableCell className="r">{Number(r.total) > best ? `+${fmt.money(Number(r.total) - best)}` : '–'}</TableCell></>
                    ) : <TableCell colSpan={7} className="muted">{r.error}</TableCell>}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {!vendorRows.length && <p className="muted">No vendor rate contract for this destination.</p>}
        </Card>
      )}
      {mode === 'customer' && quotes && (
        <Card>
          <Table>
            <TableHeader><TableRow><TableHead>Service</TableHead><TableHead className="r">Chg Wt</TableHead><TableHead className="r">Freight</TableHead><TableHead className="r">FSC</TableHead><TableHead className="r">Other</TableHead><TableHead className="r">Sale (excl. GST)</TableHead>{can('awb.vendor:view') && <><TableHead className="r">Purchase</TableHead><TableHead className="r">Margin</TableHead></>}</TableRow></TableHeader>
            <TableBody>
              {quotes.map((q) => (
                <TableRow key={q.serviceId}>
                  <TableCell>{q.serviceCode} <span className="muted">{q.serviceName}</span></TableCell>
                  <TableCell className="r">{Number(q.weights.chargeableWeight)}</TableCell>
                  {q.sale ? <><TableCell className="r">{fmt.money(q.sale.freight)}</TableCell><TableCell className="r">{fmt.money(q.sale.fuelSurcharge)}</TableCell><TableCell className="r">{fmt.money(q.sale.otherCharges)}</TableCell><TableCell className="r"><b>{fmt.money(q.sale.taxableAmount)}</b></TableCell></> : <TableCell colSpan={4} className="muted">{q.error}</TableCell>}
                  {can('awb.vendor:view') && <><TableCell className="r">{q.purchase ? fmt.money(q.purchase.taxableAmount) : '–'}</TableCell><TableCell className="r">{q.sale && q.purchase ? fmt.money(Number(q.sale.taxableAmount) - Number(q.purchase.taxableAmount)) : '–'}</TableCell></>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </Shell>
  );
}
