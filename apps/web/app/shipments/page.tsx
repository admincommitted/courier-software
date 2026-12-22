'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useApi } from '@/components/ui';
import { can, fmt, openFile } from '@/lib/api';

const STATUS = ['', 'BOOKED', 'PICKED_UP', 'IN_SCANNED', 'BAGGED', 'MANIFESTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'ON_HOLD', 'RTO', 'CANCELLED'];

const showVendorCols = () => can('awb.vendor:view');
const BASIC = ['q', 'status', 'customerId', 'from', 'to', 'onHold'];
type Choice = { value: string; label: string };
const yn: Choice[] = [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }];
const list = (...v: string[]): Choice[] => v.map((x) => ({ value: x, label: x }));
// ITD "All AWB Entry" filters: [query key, label, input kind, fixed choices]
const MORE: [string, string, 'text' | 'date' | 'select', Choice[]?][] = [
  ['awbFrom', 'AWB from', 'text'],
  ['awbTo', 'AWB to', 'text'],
  ['parentCustomerId', 'Parent customer', 'select'],
  ['serviceId', 'Service', 'select'],
  ['vendorId', 'Vendor', 'select'],
  ['productCode', 'Product', 'select'],
  ['mode', 'Mode', 'select', list('AIR', 'SURFACE', 'OCEAN')],
  ['docType', 'Dox / Non-dox', 'select', list('DOX', 'NDOX')],
  ['paymentMode', 'Payment', 'select', list('CREDIT', 'CASH', 'TOPAY', 'WALLET')],
  ['companyId', 'Company', 'select'],
  ['salesmanId', 'Salesman', 'select'],
  ['createdById', 'Booked by', 'select'],
  ['forwardingNo', 'Forwarding no.', 'text'],
  ['referenceNo', 'Reference no.', 'text'],
  ['mawbNo', 'MAWB no.', 'text'],
  ['destCity', 'Dest. city', 'text'],
  ['destPincode', 'Dest. pincode', 'text'],
  ['shipperName', 'Shipper name', 'text'],
  ['shipperCity', 'Shipper city', 'text'],
  ['shipperPhone', 'Shipper phone', 'text'],
  ['consigneeName', 'Consignee name', 'text'],
  ['consigneePhone', 'Consignee phone', 'text'],
  ['contents', 'Contents', 'text'],
  ['inscanFrom', 'In-scan from', 'date'],
  ['inscanTo', 'In-scan to', 'date'],
  ['invoiceFrom', 'Invoice from', 'date'],
  ['invoiceTo', 'Invoice to', 'date'],
  ['createdFrom', 'Entry from', 'date'],
  ['createdTo', 'Entry to', 'date'],
  ['invoiced', 'Invoiced', 'select', yn],
  ['manifested', 'Manifested', 'select', yn],
  ['inscanned', 'In-scanned', 'select', yn],
  ['delivered', 'Delivered', 'select', yn],
  ['oda', 'ODA', 'select', yn],
  ['sort', 'Sort', 'select', [{ value: 'booking_asc', label: 'Booking date, oldest first' }, { value: 'awb_asc', label: 'AWB no. A→Z' }, { value: 'awb_desc', label: 'AWB no. Z→A' }]],
];

function List() {
  const router = useRouter();
  const sp = useSearchParams();
  const [f, setF] = useState<Record<string, string>>(() => Object.fromEntries([...BASIC, ...MORE.map((m) => m[0])].map((k) => [k, sp.get(k) ?? ''])));
  const [more, setMore] = useState(() => MORE.some(([k]) => sp.get(k)));
  const [exporting, setExporting] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setSel((old) => { const n = new Set(old); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const services = useApi<any[]>(more ? '/services' : null);
  const vendors = useApi<any[]>(more && showVendorCols() ? '/vendors' : null);
  const companies = useApi<any[]>(more && can('companies:view') ? '/companies' : null);
  const staff = useApi<any[]>(more ? '/staff' : null);
  const products = useApi<any[]>(more ? '/masters/product/options' : null);
  const page = Number(sp.get('page') ?? 1);
  const qs = new URLSearchParams(Object.entries({ ...Object.fromEntries(sp.entries()), pageSize: '50' }).filter(([, v]) => v)).toString();
  const { data, error, loading } = useApi<{ items: any[]; total: number; pageSize: number }>(`/shipments?${qs}`);
  const customers = useApi<{ items: any[] }>(`/customers?pageSize=500`);
  const showVendor = showVendorCols();

  const set = (k: string) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const opts: Record<string, { value: string; label: string }[] | undefined> = {
    parentCustomerId: customers.data?.items.map((c) => ({ value: c.id, label: `${c.code} · ${c.name}` })),
    serviceId: services.data?.map((x) => ({ value: x.id, label: x.code })),
    vendorId: vendors.data?.map((x) => ({ value: x.id, label: x.code ?? x.name })),
    companyId: companies.data?.map((x) => ({ value: x.id, label: x.name })),
    salesmanId: staff.data?.map((x) => ({ value: x.id, label: x.name })),
    createdById: staff.data?.map((x) => ({ value: x.id, label: x.name })),
    productCode: products.data?.map((x) => ({ value: x.code ?? x.value ?? x.id, label: x.name ?? x.label ?? x.code })),
  };

  async function exportCsv() {
    setExporting(true);
    try {
      const params = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
      await openFile(`/shipments/export.csv?${params}`, 'awbs.csv');
    } finally {
      setExporting(false);
    }
  }

  function apply(e?: FormEvent, p = 1) {
    e?.preventDefault();
    const next = new URLSearchParams(Object.entries({ ...f, page: String(p) }).filter(([, v]) => v && v !== '1'));
    router.push(`/shipments?${next}`);
  }

  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>All AWBs</h1>
        <div className="spacer" />
        {can('awb:create') && <Link href="/shipments/new"><Button variant="primary">New booking</Button></Link>}
      </div>
      <form className="panel awb-filters" onSubmit={apply}>
        <div className="row">
          <Label>Search<Input placeholder="AWB / forwarding / reference" value={f.q} onChange={set('q')} /></Label>
          <Label>Customer
            <NativeSelect value={f.customerId} onChange={set('customerId')}>
              <option value="">All</option>
              {customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
            </NativeSelect>
          </Label>
          <Label>Status<NativeSelect value={f.status} onChange={set('status')}>{STATUS.map((s) => <option key={s} value={s}>{s || 'All'}</option>)}</NativeSelect></Label>
          <Label>From<Input type="date" value={f.from} onChange={set('from')} /></Label>
          <Label>To<Input type="date" value={f.to} onChange={set('to')} /></Label>
          <Label>Hold<NativeSelect value={f.onHold} onChange={set('onHold')}><option value="">All</option><option value="true">On hold only</option><option value="false">Not on hold</option></NativeSelect></Label>
          <Button type="submit" variant="primary">Filter</Button>
          <Button type="button" onClick={() => setMore(!more)}>{more ? 'Fewer filters' : 'More filters'}</Button>
          <Button type="button" onClick={() => { setF(Object.fromEntries(Object.keys(f).map((k) => [k, '']))); router.push('/shipments'); }}>Clear</Button>
        </div>
        {more && (
          <div className="filter-grid">
            {MORE.filter(([k]) => (k !== 'vendorId' && k !== 'forwardingNo') || showVendorCols()).map(([k, label, kind, choices]) => (
              <Label key={k}>{label}
                {kind === 'select' ? (
                  <NativeSelect value={f[k]} onChange={set(k)}>
                    <option value="">All</option>
                    {(choices ?? opts[k] ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </NativeSelect>
                ) : (
                  <Input type={kind === 'date' ? 'date' : 'text'} value={f[k]} onChange={set(k)} />
                )}
              </Label>
            ))}
          </div>
        )}
      </form>
      <ErrorBox error={error} />
      <Card>
        <div className="row" style={{ marginBottom: 8 }}>
          <span className="muted">{loading ? 'Loading…' : `${data?.total ?? 0} shipments`}</span>
          <div className="spacer" />
          <Button type="button" disabled={!sel.size} onClick={() => openFile(`/shipments/awb-labels?ids=${[...sel].join(',')}`)}>Print labels{sel.size ? ` (${sel.size})` : ''}</Button>
          {can('awb:export') && <Button type="button" disabled={exporting} onClick={exportCsv}>{exporting ? 'Exporting…' : 'Export CSV'}</Button>}
        </div>
        <Table>
          <TableHeader>
            <TableRow><TableHead><Input type="checkbox" aria-label="Select all" checked={!!data?.items.length && data.items.every((x) => sel.has(x.id))} onChange={(e) => setSel(e.target.checked ? new Set(data?.items.map((x) => x.id)) : new Set())} /></TableHead><TableHead>AWB</TableHead><TableHead>Date</TableHead><TableHead>Customer</TableHead><TableHead>Service</TableHead>{showVendor && <TableHead>Forwarding no.</TableHead>}<TableHead>Consignee</TableHead><TableHead>Dest.</TableHead><TableHead className="r">Pcs</TableHead><TableHead className="r">Chg Wt</TableHead><TableHead className="r">Amount</TableHead><TableHead>Invoice</TableHead><TableHead>Status</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {data?.items.map((s) => (
              <TableRow key={s.id}>
                <TableCell><Input type="checkbox" aria-label={`Select ${s.awbNo}`} checked={sel.has(s.id)} onChange={() => toggle(s.id)} /></TableCell>
                <TableCell><Link href={`/shipments/${s.awbNo}`}>{s.awbNo}</Link></TableCell>
                <TableCell>{fmt.date(s.bookingDate)}</TableCell>
                <TableCell>{s.customer.code}</TableCell>
                <TableCell>{s.service.code}</TableCell>
                {showVendor && <TableCell>{s.forwardingNo ?? ''}</TableCell>}
                <TableCell>{s.consignee?.name}</TableCell>
                <TableCell>{s.destCountry}</TableCell>
                <TableCell className="r">{s.pieces}</TableCell>
                <TableCell className="r">{Number(s.chargeableWeight)}</TableCell>
                <TableCell className="r">{fmt.money(s.taxableAmount)}</TableCell>
                <TableCell>{s.invoice?.invoiceNo ?? ''}</TableCell>
                <TableCell><Badge value={s.status} />{s.onHold && <span className="tag-hold" title={s.holdReason}>HOLD</span>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {data && data.total > data.pageSize && (
          <div className="row" style={{ marginTop: 12 }}>
            <Button disabled={page <= 1} onClick={() => apply(undefined, page - 1)}>Previous</Button>
            <span className="muted">Page {page} of {Math.ceil(data.total / data.pageSize)}</span>
            <Button disabled={page * data.pageSize >= data.total} onClick={() => apply(undefined, page + 1)}>Next</Button>
          </div>
        )}
      </Card>
    </>
  );
}

export default function ShipmentsPage() {
  return (
    <Shell title="All AWBs">
      <Suspense><List /></Suspense>
    </Shell>
  );
}
