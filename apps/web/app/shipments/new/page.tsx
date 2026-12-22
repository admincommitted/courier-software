'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, ApiError, can, fmt, openFile } from '@/lib/api';
import { Addr, AddressFields, BoxRow, clean, emptyAddr, ItemRow, volKg } from '@/components/booking';
import BookingExtras, { Catalog, Extra, extraBody, sectionShown } from '@/components/BookingExtras';
import { BookingSalesBilling, emptySalesForm, SalesForm, salesFormUsed, toOverride } from '@/components/SalesBilling';

export default function NewBooking() {
  const router = useRouter();
  const customers = useApi<{ items: any[] }>('/customers?pageSize=500&active=true');
  const services = useApi<any[]>('/services');
  const catalog = useApi<Catalog>('/shipments/booking-fields');
  const hubs = useApi<any[]>('/hubs');
  const [customerId, setCustomerId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [hubId, setHubId] = useState('');
  const [docType, setDocType] = useState<'NDOX' | 'DOX'>('NDOX');
  const products = useApi<any[]>('/masters/product/options');
  const productRows = useApi<{ items: any[] }>('/masters/product?active=true&pageSize=200');
  const dispatchTypes = useApi<any[]>('/masters/dispatch-type/options');
  const insurers = useApi<any[]>('/masters/insurance-by/options');
  const [productCode, setProductCode] = useState('');
  const [dispatchType, setDispatchType] = useState('');
  const [insuranceBy, setInsuranceBy] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [spotRequestNo, setSpotRequestNo] = useState(() => (typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('spot') ?? ''));
  const [awbNo, setAwbNo] = useState('');
  const [shipper, setShipper] = useState<Addr>(emptyAddr('IN'));
  const [consignee, setConsignee] = useState<Addr>(emptyAddr());
  const [boxes, setBoxes] = useState<BoxRow[]>([{ length: '', breadth: '', height: '', weight: '' }]);
  const [actualWeight, setActualWeight] = useState('');
  const [items, setItems] = useState<ItemRow[]>([{ description: '', hsCode: '', quantity: '1', unitValue: '' }]);
  const [declaredValue, setDeclaredValue] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [paymentMode, setPaymentMode] = useState('CREDIT');
  const [bookWithCarrier, setBookWithCarrier] = useState(false);
  const [quotes, setQuotes] = useState<any[] | null>(null);
  const [sales, setSales] = useState<SalesForm>(emptySalesForm());
  const quote = useAction();
  const save = useAction();
  const [saving, setSaving] = useState(false);
  // ITD header fields
  const companies = useApi<any[]>(can('companies:view') ? '/companies' : null);
  const staff = useApi<any[]>('/staff');
  const istToday = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const [hdr, setHdr] = useState<Record<string, string>>({ bookingDate: istToday });
  const [ext, setExt] = useState<Extra>({});
  const h = (k: string, label: string, props: Record<string, unknown> = {}) => (
    <Label>{label}<Input value={hdr[k] ?? ''} onChange={(e) => setHdr({ ...hdr, [k]: e.target.value })} {...props} /></Label>
  );
  // ITD Inventory / Material grid
  type Mat = { inventoryId: string; name: string; hsCode: string; quantity: string; unitRate: string; gstType: string; taxPercent: string };
  const emptyMat = (): Mat => ({ inventoryId: '', name: '', hsCode: '', quantity: '1', unitRate: '', gstType: 'NONE', taxPercent: '0' });
  const [mats, setMats] = useState<Mat[]>([]);
  const inventory = useApi<{ items: any[] }>(customerId ? '/masters/inventory?active=true&pageSize=500' : null);
  const invRows = (inventory.data?.items ?? []).filter((x) => !x.data?.customer || x.data.customer === customerId);
  const setMat = (i: number, patch: Partial<Mat>) => setMats(mats.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  const matCalc = (m: Mat) => {
    const taxable = (Number(m.quantity) || 0) * (Number(m.unitRate) || 0);
    const tax = m.gstType === 'NONE' ? 0 : (taxable * (Number(m.taxPercent) || 0)) / 100;
    return { igst: m.gstType === 'IGST' ? tax : 0, cgst: m.gstType === 'CGST_SGST' ? tax / 2 : 0, sgst: m.gstType === 'CGST_SGST' ? tax / 2 : 0, amount: taxable + tax };
  };
  const [printLabel, setPrintLabel] = useState(false);
  // Service switch "Print label on AWB create / update" ticks "print label" for that service.
  useEffect(() => {
    const sv = services.data?.find((x: any) => x.id === serviceId);
    if (sv?.settings?.switches?.label_print_create_update) setPrintLabel(true);
  }, [serviceId, services.data]);
  const x = (k: string, label: string, props: Record<string, unknown> = {}) => h(`x.${k}`, label, props);
  const svc = services.data?.find((s: any) => s.id === serviceId);
  // Words that tell which carrier the service goes through (FedEx / DHL / UPS sections).
  const serviceText = svc ? [svc.code, svc.name, svc.carrierServiceCode, svc.vendor?.code, svc.vendor?.name].filter(Boolean).join(' ') : '';
  const OTHER_KEYS = ['poNumber', 'projectCode', 'ewayBillNo', 'codAmount', 'insuredValue', 'pickupAt', 'mawbNo', 'forwardingNo2', 'forwardingNo3', 'appointmentAt', 'alertEmails', 'remarks'];
  const otherFilled = Object.entries(hdr).some(([k, v]) => !!v && (k.startsWith('x.') || OTHER_KEYS.includes(k)));
  const info = useApi<any>(customerId && can('awb:create') ? `/customers/${customerId}/booking-info` : null);
  const pickups = useApi<any[]>(customerId && can('pickup:view') ? `/pickups?customerId=${customerId}` : null);
  // Weight extras
  const [unit, setUnit] = useState<'KG' | 'GRAM'>('KG');
  const [consignerWeight, setConsignerWeight] = useState('');
  const [addWeight, setAddWeight] = useState('');
  const [manual, setManual] = useState(false);
  const [ovr, setOvr] = useState({ actualWeight: '', volumetricWeight: '', chargeableWeight: '' });
  // Export
  const [exp, setExp] = useState<Record<string, string>>({});
  const [igstPaid, setIgstPaid] = useState(false);
  const [saveShipperAs, setSaveShipperAs] = useState('');
  const [saveConsigneeAs, setSaveConsigneeAs] = useState('');
  const [confirm, setConfirm] = useState<{ code: string; message: string } | null>(null);
  const [okValue, setOkValue] = useState(false);
  const [okLimit, setOkLimit] = useState(false);
  const divisor = services.data?.find((x) => x.id === serviceId)?.volumetricDivisor ?? 5000;
  const kg = (v: string) => (unit === 'GRAM' ? (Number(v) || 0) / 1000 : Number(v) || 0);

  // Prefill shipper and booking defaults (customer form > Booking rules) from the customer master.
  useEffect(() => {
    const c = customers.data?.items.find((x) => x.id === customerId);
    const b = c?.settings?.booking;
    if (c?.salesmanId) setHdr((x) => ({ ...x, salesmanId: x.salesmanId || c.salesmanId }));
    if (c?.billingCompanyId) setHdr((x) => ({ ...x, companyId: x.companyId || c.billingCompanyId }));
    if (c?.originHubId) setHubId((v) => v || c.originHubId);
    if (b?.defaultServiceId) setServiceId((v) => v || b.defaultServiceId);
    if (b?.defaultPaymentMode) setPaymentMode(b.defaultPaymentMode);
    if (b?.defaultProductCode) setProductCode((v) => v || b.defaultProductCode);
    if (c) setShipper((s) => ({ ...s, name: s.name || c.contactPerson || c.name, company: c.name, phone: s.phone || c.phone || '', email: s.email || c.email || '', line1: s.line1 || c.address || '', city: s.city || c.city || '', state: s.state || c.state || '', pincode: s.pincode || c.pincode || '', taxId: s.taxId || c.gstin || '' }));
  }, [customerId, customers.data]);

  // One row per piece, like the old panel: PCS sets the number of rows.
  const boxBody = () =>
    boxes
      .filter((b) => b.weight || b.length)
      .map((b) => ({ length: Number(b.length || 0), breadth: Number(b.breadth || 0), height: Number(b.height || 0), weight: kg(b.weight), count: Math.max(1, Number(b.count) || 1) }));
  const piecesTotal = boxes.reduce((n, b) => n + Math.max(1, Number(b.count) || 1), 0);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const rowWt = (b: BoxRow) => kg(b.weight) * Math.max(1, Number(b.count) || 1);
  const tot0 = boxes.reduce((t, b) => ({ wt: t.wt + rowWt(b), vol: t.vol + volKg(b, divisor), chg: t.chg + Math.max(rowWt(b), volKg(b, divisor)) }), { wt: 0, vol: 0, chg: 0 });
  const tot = { ...tot0, chg: Math.max(tot0.chg, Number(consignerWeight) || 0, Number(addWeight) || 0) };
  const emptyBox = (): BoxRow => ({ length: '', breadth: '', height: '', weight: '' });
  const [pcsText, setPcsText] = useState('1');
  function setPcs(v: string) {
    setPcsText(v);
    if (!v.trim()) return; // let the user clear the box and type a new number
    const n = Math.max(1, Math.min(200, Math.floor(Number(v) || 1)));
    setBoxes((old) => (n > old.length ? [...old, ...Array.from({ length: n - old.length }, emptyBox)] : old.slice(0, n)));
  }
  const copyFirst = () => setBoxes((old) => old.map(() => ({ ...old[0] })));

  async function getQuotes() {
    if (!customerId || consignee.country.length !== 2) return quote.setError('Select customer and consignee country first');
    const r = await quote.run(() => api('/rates/quote', { body: { customerId, destCountry: consignee.country, docType, boxes: boxBody(), actualWeight: actualWeight ? Number(actualWeight) : undefined } }));
    if (r) setQuotes(r);
  }

  async function submit(e?: FormEvent, extra: { confirmValue?: boolean; confirmOverLimit?: boolean } = {}) {
    e?.preventDefault();
    const num = (v?: string) => (v ? Number(v) : undefined);
    const str = (v?: string) => (v ? v : undefined);
    const body = {
      ...Object.fromEntries(['companyId', 'salesmanId', 'pickupRequestId', 'poNumber', 'projectCode', 'remarks', 'ewayBillNo', 'mawbNo', 'forwardingNo2', 'forwardingNo3', 'alertEmails'].map((k) => [k, str(hdr[k])])),
      bookingDate: str(hdr.bookingDate),
      pickupAt: hdr.pickupAt ? new Date(hdr.pickupAt).toISOString() : undefined,
      codAmount: num(hdr.codAmount),
      appointmentAt: hdr.appointmentAt ? new Date(hdr.appointmentAt).toISOString() : undefined,
      bookingExtra: (() => {
        const e: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(hdr)) if (k.startsWith('x.') && v) e[k.slice(2)] = ['pickupCount', 'totalQuantity'].includes(k.slice(2)) ? Number(v) : v === 'on' ? true : v;
        Object.assign(e, extraBody(ext));
        return Object.keys(e).length ? e : undefined;
      })(),
      materials: mats.filter((m) => m.name).length ? mats.filter((m) => m.name).map((m) => ({ inventoryId: m.inventoryId || undefined, name: m.name, hsCode: m.hsCode || undefined, quantity: Number(m.quantity || 1), unitRate: Number(m.unitRate || 0), gstType: m.gstType, taxPercent: Number(m.taxPercent || 0) })) : undefined,
      insuredValue: num(hdr.insuredValue),
      consignerWeight: num(consignerWeight),
      addWeight: num(addWeight),
      weightOverride: manual && (ovr.actualWeight || ovr.volumetricWeight || ovr.chargeableWeight) ? { actualWeight: num(ovr.actualWeight), volumetricWeight: num(ovr.volumetricWeight), chargeableWeight: num(ovr.chargeableWeight) } : undefined,
      exportType: str(exp.exportType), csbForm: str(exp.csbForm), incoterm: str(exp.incoterm), exportReason: str(exp.exportReason),
      commercialInvoiceNo: str(exp.commercialInvoiceNo), commercialInvoiceDate: str(exp.commercialInvoiceDate), igstPaid: igstPaid || undefined,
      saveShipperAs: str(saveShipperAs), saveConsigneeAs: str(saveConsigneeAs),
      confirmValue: extra.confirmValue ?? okValue ? true : undefined,
      confirmOverLimit: extra.confirmOverLimit ?? okLimit ? true : undefined,
      awbNo: awbNo || undefined,
      customerId,
      serviceId,
      hubId: hubId || undefined,
      docType,
      productCode: productCode || undefined,
      dispatchType: dispatchType || undefined,
      insuranceBy: insuranceBy || undefined,
      referenceNo: referenceNo || undefined,
      spotRequestNo: spotRequestNo || undefined,
      shipper: clean(shipper),
      consignee: clean(consignee),
      boxes: boxBody(),
      pieces: piecesTotal,
      actualWeight: actualWeight ? kg(actualWeight) : undefined,
      items: items.filter((i) => i.description).map((i) => ({
        description: i.description, hsCode: i.hsCode || undefined, quantity: Number(i.quantity || 1), unitValue: Number(i.unitValue || 0),
        boxNo: i.boxNo ? Number(i.boxNo) : undefined, commodityCode: i.commodityCode || undefined, countryOfOrigin: i.countryOfOrigin || undefined, weight: i.weight ? Number(i.weight) : undefined, gstRate: i.gstRate ? Number(i.gstRate) : undefined,
      })),
      declaredValue: Number(declaredValue || 0),
      currency,
      contents: items.map((i) => i.description).filter(Boolean).join(', ') || undefined,
      paymentMode,
      bookWithCarrier,
      salesBilling: salesFormUsed(sales) ? { ...toOverride(sales), charges: sales.charges.length ? toOverride(sales).charges : null } : undefined,
    };
    setConfirm(null);
    save.setError(null);
    let r: any;
    setSaving(true);
    try {
      r = await api('/shipments', { body });
    } catch (err) {
      setSaving(false);
      const code = err instanceof ApiError ? (err.details as any)?.code : undefined;
      if (err instanceof ApiError && err.status === 409 && (code === 'CONFIRM_VALUE' || code === 'CONFIRM_OVER_LIMIT')) setConfirm({ code, message: err.message });
      else save.setError(err instanceof Error ? err.message : String(err));
      return;
    }
    if (r && printLabel) await openFile(`/shipments/${r.id}/awb-label`).catch(() => undefined);
    if (r) router.push(`/shipments/${r.awbNo}${r.carrierError ? '?carrierError=' + encodeURIComponent(r.carrierError) : ''}`);
  }

  const selectedSale = quotes?.find((q) => q.serviceId === serviceId)?.sale ?? null;
  const setBox = (i: number, k: keyof BoxRow, v: string) => setBoxes(boxes.map((b, j) => (j === i ? { ...b, [k]: v } : b)));
  const setItem = (i: number, k: keyof ItemRow, v: string) => setItems(items.map((b, j) => (j === i ? { ...b, [k]: v } : b)));

  return (
    <Shell title="New booking">
      <div className="row" style={{ marginBottom: 8 }}><h1 style={{ margin: 0 }}>New booking</h1><div className="spacer" /><Button type="submit" variant="primary" form="booking-form" disabled={saving}>{saving ? 'Saving…' : 'Save booking'}</Button></div>
      <form id="booking-form" className="booking" onSubmit={submit}>
        <ErrorBox error={customers.error || services.error} />
        <div className="bk-grid">
        <Card className="sec tone-blue a-d">
          <h2>Booking details</h2>
          <div className="addr-grid">
            <Label>Customer *
              <NativeSelect value={customerId} onChange={(e) => setCustomerId(e.target.value)} required>
                <option value="">Select…</option>
                {customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
              </NativeSelect>
            </Label>
            <Label>Service *
              <NativeSelect value={serviceId} onChange={(e) => setServiceId(e.target.value)} required>
                <option value="">Select…</option>
                {services.data?.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
              </NativeSelect>
            </Label>
            <Label>Hub
              <NativeSelect value={hubId} onChange={(e) => setHubId(e.target.value)}>
                <option value="">–</option>
                {hubs.data?.map((h) => <option key={h.id} value={h.id}>{h.code} · {h.name}</option>)}
              </NativeSelect>
            </Label>
            {!!products.data?.length && (
              <Label>Product
                <NativeSelect value={productCode} onChange={(e) => {
                  const code = e.target.value;
                  setProductCode(code);
                  const fmt = productRows.data?.items.find((p) => p.code === code)?.data?.format;
                  if (fmt === 'DOX' || fmt === 'NDOX') setDocType(fmt);
                }}>
                  <option value="">–</option>
                  {products.data.map((p) => <option key={p.id} value={p.code}>{p.code} · {p.name}</option>)}
                </NativeSelect>
              </Label>
            )}
            {!!dispatchTypes.data?.length && (
              <Label>Dispatch type<NativeSelect value={dispatchType} onChange={(e) => setDispatchType(e.target.value)}><option value="">–</option>{dispatchTypes.data.map((p) => <option key={p.id} value={p.code}>{p.name}</option>)}</NativeSelect></Label>
            )}
            {!!insurers.data?.length && (
              <Label>Insurance by<NativeSelect value={insuranceBy} onChange={(e) => setInsuranceBy(e.target.value)}><option value="">–</option>{insurers.data.map((p) => <option key={p.id} value={p.code}>{p.name}</option>)}</NativeSelect></Label>
            )}
            <Label>Type<NativeSelect disabled={!!productCode} value={docType} onChange={(e) => setDocType(e.target.value as 'DOX' | 'NDOX')}><option value="NDOX">Non-document</option><option value="DOX">Document</option></NativeSelect></Label>
            <Label>AWB no.<Input placeholder="auto" value={awbNo} onChange={(e) => setAwbNo(e.target.value.toUpperCase())} /></Label>
            <Label>Reference no.<Input value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} /></Label>
            <Label title="Accepted spot rate: the AWB is billed at that quote">Spot rate no.<Input value={spotRequestNo} onChange={(e) => setSpotRequestNo(e.target.value.toUpperCase())} placeholder="SR000001" /></Label>
            <Label>Booking date<Input type="date" value={hdr.bookingDate ?? ''} max={istToday} onChange={(e) => setHdr({ ...hdr, bookingDate: e.target.value })} /></Label>
            {!!companies.data?.length && <Label>Company<NativeSelect value={hdr.companyId ?? ''} onChange={(e) => setHdr({ ...hdr, companyId: e.target.value })}><option value="">Default</option>{companies.data.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>}
            <Label>Salesman<NativeSelect value={hdr.salesmanId ?? ''} onChange={(e) => setHdr({ ...hdr, salesmanId: e.target.value })}><option value="">–</option>{staff.data?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect></Label>
            {!!pickups.data?.length && <Label>Pickup request<NativeSelect value={hdr.pickupRequestId ?? ''} onChange={(e) => setHdr({ ...hdr, pickupRequestId: e.target.value })}><option value="">–</option>{pickups.data.filter((p) => p.status !== 'CANCELLED').map((p) => <option key={p.id} value={p.id}>{p.pickupNo} · {fmt.date(p.pickupDate)} · {p.status}</option>)}</NativeSelect></Label>}
            <Label>Payment<NativeSelect value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}><option>CREDIT</option><option>CASH</option><option>TOPAY</option><option>WALLET</option></NativeSelect></Label>
          </div>
        </Card>
          <AddressFields title="Shipper" value={shipper} onChange={setShipper} tone="tone-teal" customerId={customerId || undefined} kind="SHIPPER" saveAs={saveShipperAs} onSaveAs={setSaveShipperAs} hideMore={!sectionShown(catalog.data, 'Shipper / consignee more details', false)} />
          <AddressFields title="Consignee" value={consignee} onChange={setConsignee} tone="tone-violet" customerId={customerId || undefined} kind="CONSIGNEE" saveAs={saveConsigneeAs} onSaveAs={setSaveConsigneeAs} hideMore={!sectionShown(catalog.data, 'Shipper / consignee more details', false)} />
        <Card className="sec tone-orange a-w">
          <h2>Weight & boxes</h2>
          <div className="dim-summary">
            <Label>Rows<Input type="number" min="1" max="200" step="1" value={pcsText} onChange={(e) => setPcs(e.target.value)} onBlur={() => setPcsText(String(boxes.length))} /></Label>
            <div><span>PCS</span><b>{piecesTotal}</b></div>
            <Label>Unit<NativeSelect value={unit} onChange={(e) => setUnit(e.target.value as 'KG' | 'GRAM')}><option value="KG">KG</option><option value="GRAM">GRAM</option></NativeSelect></Label>
            <div><span>Actual wt</span><b>{r2(tot.wt)} kg</b></div>
            <div><span>Volumetric wt</span><b>{r2(tot.vol)} kg</b></div>
            <div className="chg"><span>Chargeable wt</span><b>{r2(tot.chg)} kg</b></div>
            {boxes.length > 1 && <Button type="button" onClick={copyFirst}>Copy box 1 to all</Button>}
          </div>
          <Table className="dims">
            <TableHeader><TableRow><TableHead>Row</TableHead><TableHead title="Same-size boxes in this row">Boxes</TableHead><TableHead>Wt per box ({unit === 'GRAM' ? 'g' : 'kg'})</TableHead><TableHead>L (cm)</TableHead><TableHead>B (cm)</TableHead><TableHead>H (cm)</TableHead><TableHead className="r">Vol wt</TableHead><TableHead className="r">Chg wt</TableHead></TableRow></TableHeader>
            <TableBody>
              {boxes.map((b, i) => (
                <TableRow key={i}>
                  <TableCell className="muted">{i + 1}</TableCell>
                  <TableCell><Input type="number" min="1" step="1" value={b.count ?? '1'} onChange={(e) => setBox(i, 'count', e.target.value)} /></TableCell>
                  {(['weight', 'length', 'breadth', 'height'] as const).map((k) => (
                    <TableCell key={k}><Input type="number" step="0.01" min="0" value={b[k]} onChange={(e) => setBox(i, k, e.target.value)} /></TableCell>
                  ))}
                  <TableCell className={`r ro ${volKg(b, divisor) > rowWt(b) ? 'neg' : ''}`}>{volKg(b, divisor) ? r2(volKg(b, divisor)) : '–'}</TableCell>
                  <TableCell className="r ro">{volKg(b, divisor) || rowWt(b) ? r2(Math.max(volKg(b, divisor), rowWt(b))) : '–'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="muted" style={{ fontSize: 11.5, margin: '6px 0 0' }}>Vol = L × B × H ÷ {divisor} × boxes; chargeable = highest of actual, vol, consigner and ADD weight. The server applies the customer's weight rules and rounding.</p>
          <div className="wt-extra">
            <Label>Consigner wt (kg)<Input type="number" min="0" step="0.01" value={consignerWeight} onChange={(e) => setConsignerWeight(e.target.value)} /></Label>
            <Label>ADD wt (kg)<Input type="number" min="0" step="0.01" value={addWeight} onChange={(e) => setAddWeight(e.target.value)} /></Label>
            {can('awb.weight:manual') && <Label className="inline-check"><Input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} /> Edit weights by hand</Label>}
            {manual && (['actualWeight', 'volumetricWeight', 'chargeableWeight'] as const).map((k) => (
              <Label key={k}>{k === 'actualWeight' ? 'Actual' : k === 'volumetricWeight' ? 'Volumetric' : 'Chargeable'} (kg)<Input type="number" min="0" step="0.001" value={ovr[k]} onChange={(e) => setOvr({ ...ovr, [k]: e.target.value })} /></Label>
            ))}
          </div>
        </Card>
        <Card className="sec tone-green a-i">
          <h2>Contents</h2>
          <Table className="items-grid">
            <colgroup><col style={{ width: '6%' }} /><col style={{ width: '30%' }} /><col style={{ width: '10%' }} /><col style={{ width: '10%' }} /><col style={{ width: '6%' }} /><col style={{ width: '7%' }} /><col style={{ width: '8%' }} /><col style={{ width: '10%' }} /><col style={{ width: '8%' }} /><col style={{ width: '5%' }} /></colgroup>
            <TableHeader><TableRow><TableHead title="Box no.">Box</TableHead><TableHead>Description</TableHead><TableHead>HS code</TableHead><TableHead>Commodity code</TableHead><TableHead title="Country of origin">COO</TableHead><TableHead>Qty</TableHead><TableHead title="Unit weight (kg)">Unit wt</TableHead><TableHead>Unit value</TableHead><TableHead>GST %</TableHead><TableHead></TableHead></TableRow></TableHeader>
            <TableBody>
              {items.map((it, i) => (
                <TableRow key={i}>
                  <TableCell><Input type="number" min="1" value={it.boxNo ?? ''} onChange={(e) => setItem(i, 'boxNo', e.target.value)} style={{ width: 46 }} /></TableCell>
                  <TableCell><Input value={it.description} onChange={(e) => setItem(i, 'description', e.target.value)} style={{ width: '100%' }} /></TableCell>
                  <TableCell><Input value={it.hsCode} onChange={(e) => setItem(i, 'hsCode', e.target.value)} style={{ width: 90 }} /></TableCell>
                  <TableCell><Input value={it.commodityCode ?? ''} onChange={(e) => setItem(i, 'commodityCode', e.target.value)} style={{ width: 80 }} /></TableCell>
                  <TableCell><Input value={it.countryOfOrigin ?? ''} maxLength={2} placeholder="IN" onChange={(e) => setItem(i, 'countryOfOrigin', e.target.value.toUpperCase())} style={{ width: 44 }} /></TableCell>
                  <TableCell><Input type="number" min="1" value={it.quantity} onChange={(e) => setItem(i, 'quantity', e.target.value)} style={{ width: 70 }} /></TableCell>
                  <TableCell><Input type="number" min="0" step="0.001" value={it.weight ?? ''} onChange={(e) => setItem(i, 'weight', e.target.value)} style={{ width: 70 }} /></TableCell>
                  <TableCell><Input type="number" min="0" step="0.01" value={it.unitValue} onChange={(e) => setItem(i, 'unitValue', e.target.value)} style={{ width: 100 }} /></TableCell>
                  <TableCell><Input type="number" min="0" max="28" step="0.01" value={it.gstRate ?? ''} onChange={(e) => setItem(i, 'gstRate', e.target.value)} style={{ width: 56 }} /></TableCell>
                  <TableCell>{items.length > 1 && <Button type="button" variant="link" title="Remove item" aria-label="Remove item" onClick={() => setItems(items.filter((_, j) => j !== i))}>✕</Button>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="row" style={{ marginTop: 8 }}>
            <Button type="button" onClick={() => setItems([...items, { description: '', hsCode: '', quantity: '1', unitValue: '' }])}>+ Add item</Button>
            <Label>Declared value<Input type="number" min="0" step="0.01" value={declaredValue} onChange={(e) => setDeclaredValue(e.target.value)} style={{ width: 140 }} /></Label>
            <Label>Currency<Input value={currency} maxLength={3} onChange={(e) => setCurrency(e.target.value.toUpperCase())} style={{ width: 80 }} /></Label>
          </div>
        </Card>
        </div>
        <Card className="sec tone-teal">
          <div className="row"><h2 style={{ margin: 0 }}>Inventory / material</h2><div className="spacer" /><Button type="button" onClick={() => setMats([...mats, emptyMat()])}>+ Add material</Button></div>
          {mats.length > 0 && (
            <Table className="dims" style={{ marginTop: 6 }}>
              <TableHeader><TableRow><TableHead>Inventory no.</TableHead><TableHead>Name</TableHead><TableHead className="r">Avail. qty</TableHead><TableHead>HS code</TableHead><TableHead>Qty</TableHead><TableHead>Unit rate</TableHead><TableHead>GST type</TableHead><TableHead>Tax %</TableHead><TableHead className="r">IGST</TableHead><TableHead className="r">CGST</TableHead><TableHead className="r">SGST</TableHead><TableHead className="r">Amount</TableHead><TableHead></TableHead></TableRow></TableHeader>
              <TableBody>
                {mats.map((m, i) => {
                  const inv = invRows.find((r) => r.id === m.inventoryId);
                  const c = matCalc(m);
                  return (
                    <TableRow key={i}>
                      <TableCell><NativeSelect value={m.inventoryId} onChange={(e) => {
                        const r = invRows.find((y) => y.id === e.target.value);
                        setMat(i, r ? { inventoryId: r.id, name: r.name, hsCode: r.data?.hsCode ?? '', unitRate: String(r.data?.unitRate ?? ''), gstType: r.data?.gstType || 'NONE', taxPercent: String(r.data?.taxPercent ?? 0) } : { inventoryId: '' });
                      }}><option value="">Free text</option>{invRows.map((r) => <option key={r.id} value={r.id}>{r.code}</option>)}</NativeSelect></TableCell>
                      <TableCell><Input value={m.name} onChange={(e) => setMat(i, { name: e.target.value })} style={{ width: 170 }} /></TableCell>
                      <TableCell className="r ro">{inv ? Number(inv.data?.availableQty ?? 0) : '–'}</TableCell>
                      <TableCell><Input value={m.hsCode} onChange={(e) => setMat(i, { hsCode: e.target.value })} style={{ width: 90 }} /></TableCell>
                      <TableCell><Input type="number" min="0" step="any" value={m.quantity} onChange={(e) => setMat(i, { quantity: e.target.value })} style={{ width: 64 }} /></TableCell>
                      <TableCell><Input type="number" min="0" step="0.01" value={m.unitRate} onChange={(e) => setMat(i, { unitRate: e.target.value })} style={{ width: 84 }} /></TableCell>
                      <TableCell><NativeSelect value={m.gstType} onChange={(e) => setMat(i, { gstType: e.target.value })}><option value="NONE">None</option><option value="IGST">IGST</option><option value="CGST_SGST">CGST + SGST</option></NativeSelect></TableCell>
                      <TableCell><Input type="number" min="0" max="28" step="0.01" value={m.taxPercent} onChange={(e) => setMat(i, { taxPercent: e.target.value })} style={{ width: 56 }} /></TableCell>
                      <TableCell className="r ro">{fmt.money(c.igst)}</TableCell><TableCell className="r ro">{fmt.money(c.cgst)}</TableCell><TableCell className="r ro">{fmt.money(c.sgst)}</TableCell><TableCell className="r ro"><b>{fmt.money(c.amount)}</b></TableCell>
                      <TableCell><Button type="button" variant="link" onClick={() => setMats(mats.filter((_, j) => j !== i))}>Remove</Button></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          {!mats.length && <p className="muted" style={{ fontSize: 11.5, margin: '4px 0 0' }}>Pick items from the customer's inventory (Masters &gt; Inventory); booking takes the quantity out of stock.</p>}
        </Card>
        {info.data && (
          <div className="cust-info">
            <span><b>{info.data.code}</b> {info.data.name}</span>
            {info.data.gstin && <span>GST {info.data.gstin}</span>}
            {info.data.iec && <span>IEC {info.data.iec}</span>}
            {info.data.adCode && <span>AD {info.data.adCode}</span>}
            {info.data.lutNo && <span className={info.data.lutExpired ? 'neg' : ''}>LUT {info.data.lutNo}{info.data.lutValidTill ? ` till ${fmt.date(info.data.lutValidTill)}` : ''}{info.data.lutExpired ? ' (expired)' : ''}</span>}
            <span>Credit limit ₹{fmt.money(info.data.creditLimit)}</span>
            <span className={Number(info.data.exposure) > Number(info.data.creditLimit) && Number(info.data.creditLimit) > 0 ? 'neg' : ''}>Exposure ₹{fmt.money(info.data.exposure)}</span>
            {info.data.walletEnabled && <span>Wallet ₹{fmt.money(info.data.walletBalance)}</span>}
            {info.data.contracts?.length > 0 && <span>{info.data.contracts.length} rate contract{info.data.contracts.length > 1 ? 's' : ''}</span>}
            {info.data.weightRules?.length > 0 && <span>Weight rules: {info.data.weightRules.map((w: any) => `${w.service?.code ?? 'all'} ÷${w.volumetricDivisor ?? '–'}${w.halfWeight ? ' half' : ''}`).join(', ')}</span>}
          </div>
        )}
        <div className="bk-more">
          {sectionShown(catalog.data, 'Other details', otherFilled) && <Card className="sec tone-blue">
            <h2>Other details</h2>
            <div className="addr-grid dense-grid">
              {h('poNumber', 'PO no.')}
              {h('projectCode', 'Project code')}
              {h('ewayBillNo', 'E-way bill no.', { inputMode: 'numeric', maxLength: 12, pattern: '\\d{12}', title: '12 digits' })}
              {h('codAmount', 'COD amount', { type: 'number', min: 0, step: '0.01' })}
              {h('insuredValue', 'Insured value', { type: 'number', min: 0, step: '0.01' })}
              {h('pickupAt', 'Pickup time', { type: 'datetime-local' })}
              {h('mawbNo', 'MAWB no.')}
              {h('forwardingNo2', 'Forwarding no. 2')}
              {h('forwardingNo3', 'Forwarding no. 3')}
              {h('appointmentAt', 'Appointment delivery', { type: 'datetime-local' })}
              {x('collectDateFrom', 'Collect date from', { type: 'date' })}
              {x('shipmentType', 'Shipment type')}
              {x('tokenNo', 'Token no.')}
              {x('jobNo', 'Job number')}
              {x('shippingBillNo', 'Shipping bill no.')}
              {x('shippingBillDate', 'Shipping bill date', { type: 'date' })}
              {x('entryNo', 'Entry number')}
              {x('pickupCount', 'Pickup count', { type: 'number', min: 0, step: 1 })}
              {x('totalQuantity', 'Total quantity', { type: 'number', min: 0, step: 1 })}
              {x('uspsNo', 'USPS number')}
              {x('forwarder', 'Forwarder')}
              {x('runNo', 'Run number')}
              {x('projectName', 'Project name')}
              {x('estimateNo', 'Estimate no.')}
              {x('brand', 'Brand')}
              <Label className="inline-check"><Input type="checkbox" checked={hdr['x.signatureRequired'] === 'on'} onChange={(e) => setHdr({ ...hdr, 'x.signatureRequired': e.target.checked ? 'on' : '' })} /> Signature required</Label>
              <Label className="inline-check"><Input type="checkbox" checked={hdr['x.isDraft'] === 'on'} onChange={(e) => setHdr({ ...hdr, 'x.isDraft': e.target.checked ? 'on' : '' })} /> Draft entry</Label>
              <div className="span2">{h('alertEmails', 'Alert emails (comma separated)')}</div>
              <div className="span2">{h('remarks', 'Remarks')}</div>
            </div>
          </Card>}
          <BookingExtras value={ext} onChange={setExt} exporting={shipper.country === 'IN' && consignee.country.length === 2 && consignee.country !== 'IN'} serviceText={serviceText} catalog={catalog} />
          {shipper.country === 'IN' && consignee.country.length === 2 && consignee.country !== 'IN' && (
            <Card className="sec tone-green">
              <h2>Export & customs</h2>
              <div className="addr-grid">
                <Label>Export type<NativeSelect value={exp.exportType ?? ''} onChange={(e) => setExp({ ...exp, exportType: e.target.value })}><option value="">–</option>{['COMMERCIAL', 'SAMPLE', 'GIFT', 'PERSONAL', 'ECOMMERCE', 'DOCUMENT'].map((x) => <option key={x}>{x}</option>)}</NativeSelect></Label>
                <Label>CSB form<NativeSelect value={exp.csbForm ?? ''} onChange={(e) => setExp({ ...exp, csbForm: e.target.value })}><option value="">Auto</option><option value="CSB_III">CSB III</option><option value="CSB_IV">CSB IV</option><option value="CSB_V">CSB V</option></NativeSelect></Label>
                <Label>Incoterm<NativeSelect value={exp.incoterm ?? ''} onChange={(e) => setExp({ ...exp, incoterm: e.target.value })}><option value="">–</option>{['DAP', 'DDP', 'DDU', 'EXW', 'FCA', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP'].map((x) => <option key={x}>{x}</option>)}</NativeSelect></Label>
                <Label>Export reason<Input value={exp.exportReason ?? ''} onChange={(e) => setExp({ ...exp, exportReason: e.target.value })} /></Label>
                <Label>Commercial invoice no.<Input value={exp.commercialInvoiceNo ?? ''} onChange={(e) => setExp({ ...exp, commercialInvoiceNo: e.target.value })} /></Label>
                <Label>Invoice date<Input type="date" value={exp.commercialInvoiceDate ?? ''} onChange={(e) => setExp({ ...exp, commercialInvoiceDate: e.target.value })} /></Label>
                <Label className="inline-check"><Input type="checkbox" checked={igstPaid} onChange={(e) => setIgstPaid(e.target.checked)} /> IGST paid (export under payment of IGST)</Label>
              </div>
              <p className="muted" style={{ fontSize: 11.5, margin: '4px 0 0' }}>CSB V (e-commerce) needs 1 piece, LUT, bank account and AD code on the customer; these are checked on save.</p>
            </Card>
          )}
        </div>
        <Card className="sec tone-pink">
          <div className="row">
            <h2 style={{ margin: 0 }}>Rates</h2>
            <Button type="button" onClick={getQuotes} disabled={quote.busy}>{quote.busy ? 'Calculating…' : 'Compare service rates'}</Button>
          </div>
          <ErrorBox error={quote.error} />
          {quotes && (
            <Table style={{ marginTop: 10 }}>
              <TableHeader><TableRow><TableHead>Service</TableHead><TableHead className="r">Chg Wt</TableHead><TableHead className="r">Freight</TableHead><TableHead className="r">FSC</TableHead><TableHead className="r">Other</TableHead><TableHead className="r">Total (excl. GST)</TableHead>{can('awb.vendor:view') && <TableHead className="r">Purchase</TableHead>}<TableHead></TableHead></TableRow></TableHeader>
              <TableBody>
                {quotes.map((q) => (
                  <TableRow key={q.serviceId}>
                    <TableCell>{q.serviceCode} <span className="muted">{q.serviceName}</span></TableCell>
                    <TableCell className="r">{Number(q.weights.chargeableWeight)}</TableCell>
                    {q.sale ? (
                      <>
                        <TableCell className="r">{fmt.money(q.sale.freight)}</TableCell>
                        <TableCell className="r">{fmt.money(q.sale.fuelSurcharge)}</TableCell>
                        <TableCell className="r">{fmt.money(q.sale.otherCharges)}</TableCell>
                        <TableCell className="r"><b>{fmt.money(q.sale.taxableAmount)}</b></TableCell>
                      </>
                    ) : (
                      <TableCell colSpan={4} className="muted">{q.error}</TableCell>
                    )}
                    {can('awb.vendor:view') && <TableCell className="r">{q.purchase ? fmt.money(q.purchase.taxableAmount) : '–'}</TableCell>}
                    <TableCell>{q.sale && <Button type="button" variant="link" onClick={() => setServiceId(q.serviceId)}>{serviceId === q.serviceId ? 'Selected' : 'Use'}</Button>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
        {can('awb.sales:edit') && selectedSale && (
          <Card>
            <h2>Sales billing · {quotes?.find((q) => q.serviceId === serviceId)?.serviceCode}</h2>
            <BookingSalesBilling sale={{ ...selectedSale, chargeableWeight: quotes?.find((q) => q.serviceId === serviceId)?.weights.chargeableWeight }} value={sales} onChange={setSales} />
          </Card>
        )}
        <ErrorBox error={save.error} />
        {confirm && (
          <div className="confirm-bar" role="alert">
            <span>{confirm.message}</span>
            <div className="spacer" />
            <Button type="button" onClick={() => setConfirm(null)}>No, let me check</Button>
            <Button type="button" variant="primary" disabled={saving} onClick={() => {
              if (confirm.code === 'CONFIRM_VALUE') { setOkValue(true); void submit(undefined, { confirmValue: true }); }
              else { setOkLimit(true); void submit(undefined, { confirmOverLimit: true }); }
            }}>Yes, save</Button>
          </div>
        )}
        <div className="row save-bar" style={{ marginBottom: 40 }}>
          {can('awb:carrier_book') && (
            <Label style={{ flexDirection: 'row', alignItems: 'center', gap: 6, color: 'var(--text)' }}>
              <Input type="checkbox" checked={bookWithCarrier} onChange={(e) => setBookWithCarrier(e.target.checked)} /> Also book with carrier API now
            </Label>
          )}
          <div className="spacer" />
          <Button type="submit" disabled={saving} onClick={() => setPrintLabel(true)}>Save and print label</Button>
          <Button type="submit" variant="primary" disabled={saving} onClick={() => setPrintLabel(false)}>{saving ? 'Saving…' : 'Save booking'}</Button>
        </div>
      </form>
    </Shell>
  );
}
