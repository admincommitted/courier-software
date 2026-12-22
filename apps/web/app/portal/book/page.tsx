'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { Addr, AddressFields, BoxRow, clean, emptyAddr, ItemRow } from '@/components/booking';
import PortalShell from '@/components/PortalShell';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, fmt } from '@/lib/api';

const emptyBox: BoxRow = { length: '', breadth: '', height: '', weight: '' };

export default function PortalBook() {
  const router = useRouter();
  const services = useApi<any[]>('/portal/services');
  const me = useApi<any>('/portal/me');
  const dutyOption = !!me.data?.features?.dutyOption;
  const [incoterm, setIncoterm] = useState<'' | 'DAP' | 'DDP'>('');
  const [docType, setDocType] = useState<'NDOX' | 'DOX'>('NDOX');
  const [referenceNo, setReferenceNo] = useState('');
  const [spotRequestNo, setSpotRequestNo] = useState(() => (typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('spot') ?? ''));
  const [shipper, setShipper] = useState<Addr>(emptyAddr('IN'));
  const [consignee, setConsignee] = useState<Addr>(emptyAddr());
  const [boxes, setBoxes] = useState<BoxRow[]>([{ ...emptyBox }]);
  const [items, setItems] = useState<ItemRow[]>([{ description: '', hsCode: '', quantity: '1', unitValue: '' }]);
  const [declaredValue, setDeclaredValue] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [serviceId, setServiceId] = useState('');
  const [quotes, setQuotes] = useState<any[] | null>(null);
  const quote = useAction();
  const save = useAction();

  const boxBody = () => boxes.filter((b) => Number(b.weight) > 0).map((b) => ({ length: Number(b.length || 0), breadth: Number(b.breadth || 0), height: Number(b.height || 0), weight: Number(b.weight) }));
  const setBox = (i: number, k: keyof BoxRow, v: string) => { setBoxes(boxes.map((b, j) => (j === i ? { ...b, [k]: v } : b))); setQuotes(null); };
  const setItem = (i: number, k: keyof ItemRow, v: string) => setItems(items.map((b, j) => (j === i ? { ...b, [k]: v } : b)));

  async function getQuotes() {
    if (consignee.country.length !== 2) return quote.setError('Enter the consignee country (2 letters) first.');
    if (!boxBody().length) return quote.setError('Enter the weight of at least one box first.');
    const r = await quote.run(() => api<any[]>('/portal/quote', { body: { destCountry: consignee.country, docType, boxes: boxBody() } }));
    if (r) {
      setQuotes(r);
      if (r.length && !r.some((q) => q.serviceId === serviceId)) setServiceId(r[0].serviceId);
      if (!r.length) quote.setError('No rate is set up for this destination yet. Please call us for a quote.');
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const body = {
      serviceId, docType, referenceNo: referenceNo || undefined,
      spotRequestNo: spotRequestNo || undefined,
      shipper: clean(shipper), consignee: clean(consignee), boxes: boxBody(),
      items: items.filter((i) => i.description).map((i) => ({ description: i.description, hsCode: i.hsCode || undefined, quantity: Number(i.quantity || 1), unitValue: Number(i.unitValue || 0) })),
      declaredValue: Number(declaredValue || 0), currency,
      incoterm: dutyOption && incoterm ? incoterm : undefined,
      contents: items.map((i) => i.description).filter(Boolean).join(', ') || undefined,
    };
    const r = await save.run(() => api('/portal/shipments', { body }));
    if (r) router.push(`/portal/shipments/${r.awbNo}?booked=1`);
  }

  const chosen = quotes?.find((q) => q.serviceId === serviceId);
  return (
    <PortalShell title="Book shipment">
      <h1>Book a shipment</h1>
      <form onSubmit={submit}>
        <div className="grid2">
          <AddressFields title="From (shipper)" value={shipper} onChange={setShipper} />
          <AddressFields title="To (consignee)" value={consignee} onChange={(a) => { setConsignee(a); if (a.country !== consignee.country) setQuotes(null); }} />
        </div>
        <Card>
          <div className="row" style={{ marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>Boxes</h2>
            <Label>Type<NativeSelect value={docType} onChange={(e) => { setDocType(e.target.value as 'DOX' | 'NDOX'); setQuotes(null); }}><option value="NDOX">Parcel (non-document)</option><option value="DOX">Document</option></NativeSelect></Label>
            <Label>Your reference<Input value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} placeholder="Order no. etc." /></Label>
            <Label>Spot rate no. (accepted quote)<Input value={spotRequestNo} onChange={(e) => setSpotRequestNo(e.target.value.toUpperCase())} placeholder="SR000001" /></Label>
          </div>
          <Table>
            <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Length (cm)</TableHead><TableHead>Breadth (cm)</TableHead><TableHead>Height (cm)</TableHead><TableHead>Weight (kg) *</TableHead><TableHead></TableHead></TableRow></TableHeader>
            <TableBody>
              {boxes.map((b, i) => (
                <TableRow key={i}>
                  <TableCell>{i + 1}</TableCell>
                  {(['length', 'breadth', 'height', 'weight'] as const).map((k) => (
                    <TableCell key={k}><Input type="number" step="0.01" min="0" value={b[k]} onChange={(e) => setBox(i, k, e.target.value)} style={{ width: 110 }} /></TableCell>
                  ))}
                  <TableCell>{boxes.length > 1 && <Button type="button" variant="link" onClick={() => { setBoxes(boxes.filter((_, j) => j !== i)); setQuotes(null); }}>Remove</Button>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="row" style={{ marginTop: 8 }}><Button type="button" onClick={() => setBoxes([...boxes, { ...emptyBox }])}>Add box</Button></div>
        </Card>
        <Card>
          <h2>What is inside</h2>
          <Table>
            <TableHeader><TableRow><TableHead>Description</TableHead><TableHead>HS code</TableHead><TableHead>Qty</TableHead><TableHead>Unit value</TableHead><TableHead></TableHead></TableRow></TableHeader>
            <TableBody>
              {items.map((it, i) => (
                <TableRow key={i}>
                  <TableCell><Input value={it.description} onChange={(e) => setItem(i, 'description', e.target.value)} style={{ width: '100%' }} /></TableCell>
                  <TableCell><Input value={it.hsCode} onChange={(e) => setItem(i, 'hsCode', e.target.value)} style={{ width: 110 }} /></TableCell>
                  <TableCell><Input type="number" min="1" value={it.quantity} onChange={(e) => setItem(i, 'quantity', e.target.value)} style={{ width: 70 }} /></TableCell>
                  <TableCell><Input type="number" min="0" step="0.01" value={it.unitValue} onChange={(e) => setItem(i, 'unitValue', e.target.value)} style={{ width: 110 }} /></TableCell>
                  <TableCell>{items.length > 1 && <Button type="button" variant="link" onClick={() => setItems(items.filter((_, j) => j !== i))}>Remove</Button>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="row" style={{ marginTop: 8 }}>
            <Button type="button" onClick={() => setItems([...items, { description: '', hsCode: '', quantity: '1', unitValue: '' }])}>Add item</Button>
            <Label>Declared value<Input type="number" min="0" step="0.01" value={declaredValue} onChange={(e) => setDeclaredValue(e.target.value)} style={{ width: 140 }} /></Label>
            <Label>Currency<Input value={currency} maxLength={3} onChange={(e) => setCurrency(e.target.value.toUpperCase())} style={{ width: 80 }} /></Label>
            {dutyOption && (
              <Label>Duties & taxes paid by<NativeSelect value={incoterm} onChange={(e) => setIncoterm(e.target.value as '' | 'DAP' | 'DDP')}>
                <option value="">As agreed with us</option><option value="DAP">Receiver (DAP)</option><option value="DDP">Shipper / you (DDP)</option>
              </NativeSelect></Label>
            )}
          </div>
        </Card>
        <Card>
          <div className="row">
            <h2 style={{ margin: 0 }}>Choose service</h2>
            <Button type="button" onClick={getQuotes} disabled={quote.busy}>{quote.busy ? 'Checking…' : 'Show prices'}</Button>
            <span className="muted">{services.data ? `${services.data.length} services available to you` : ''}</span>
          </div>
          <ErrorBox error={quote.error} />
          {quotes && quotes.length > 0 && (
            <Table style={{ marginTop: 10 }}>
              <TableHeader><TableRow><TableHead></TableHead><TableHead>Service</TableHead><TableHead className="r">Chargeable wt (kg)</TableHead><TableHead className="r">Freight</TableHead><TableHead className="r">Fuel</TableHead><TableHead className="r">Other</TableHead><TableHead className="r">Price (excl. GST)</TableHead></TableRow></TableHeader>
              <TableBody>
                {quotes.map((q) => (
                  <TableRow key={q.serviceId} className={`quote-pick ${q.serviceId === serviceId ? 'on' : ''}`} onClick={() => setServiceId(q.serviceId)}>
                    <TableCell><Input type="radio" name="svc" checked={q.serviceId === serviceId} onChange={() => setServiceId(q.serviceId)} /></TableCell>
                    <TableCell>{q.serviceName}</TableCell>
                    <TableCell className="r">{Number(q.weights.chargeableWeight)}</TableCell>
                    {q.sale ? <><TableCell className="r">{fmt.money(q.sale.freight)}</TableCell><TableCell className="r">{fmt.money(q.sale.fuelSurcharge)}</TableCell><TableCell className="r">{fmt.money(q.sale.otherCharges)}</TableCell>
                    <TableCell className="r"><b>₹ {fmt.money(q.sale.taxableAmount)}</b></TableCell></> : <TableCell className="r muted" colSpan={4}>Price on invoice</TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
        <ErrorBox error={save.error} />
        <div className="row" style={{ marginBottom: 40 }}>
          <span className="muted">Billed to your account on credit. GST is added on the invoice.</span>
          <div className="spacer" />
          <Button type="submit" variant="primary" disabled={save.busy || !chosen}>{save.busy ? 'Booking…' : chosen ? `Book with ${chosen.serviceName}` : 'Show prices to book'}</Button>
        </div>
      </form>
    </PortalShell>
  );
}
