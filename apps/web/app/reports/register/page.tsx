'use client';

import Link from 'next/link';
import { useState } from 'react';
import ReportTabs from '@/components/ReportTabs';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { can, fmt, openFile } from '@/lib/api';
import { istToday, monthStart, qs } from '@/lib/reports';

export default function Register() {
  const [f, setF] = useState({ from: monthStart(), to: istToday(), customerId: '', serviceId: '', status: '' });
  const query = qs(f);
  const r = useApi<any>(`/reports/awb-register?${query}`);
  const customers = useApi<{ items: any[] }>('/customers?pageSize=500');
  const services = useApi<any[]>('/services');
  const act = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const d = r.data;
  return (
    <Shell title="AWB register">
      <h1>Reports</h1>
      <ReportTabs />
      <Card className="row">
        <Label>From<Input type="date" value={f.from} onChange={set('from')} /></Label>
        <Label>To<Input type="date" value={f.to} onChange={set('to')} /></Label>
        <Label>Customer<NativeSelect value={f.customerId} onChange={set('customerId')}><option value="">All</option>{customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>
        <Label>Service<NativeSelect value={f.serviceId} onChange={set('serviceId')}><option value="">All</option>{services.data?.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}</NativeSelect></Label>
        <Label>Status<NativeSelect value={f.status} onChange={set('status')}><option value="">All</option>{['BOOKED', 'PICKED_UP', 'IN_SCANNED', 'BAGGED', 'MANIFESTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RTO', 'ON_HOLD', 'CANCELLED'].map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}</NativeSelect></Label>
        <div className="spacer" />
        {can('reports:export') && <Button onClick={() => act.run(() => openFile(`/reports/awb-register.csv?${query}`, `awb-register-${f.from}-${f.to}.csv`))}>Export CSV</Button>}
      </Card>
      <ErrorBox error={r.error || act.error} />
      {d && (
        <Card>
          <p className="muted" style={{ marginTop: 0 }}>{d.total} AWBs{d.truncated ? `, showing the first ${d.rows.length}. Export CSV for all.` : ''}</p>
          <Table>
            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>AWB</TableHead><TableHead>Customer</TableHead><TableHead>Service</TableHead><TableHead>Consignee</TableHead><TableHead>Dest.</TableHead><TableHead className="r">Pcs</TableHead><TableHead className="r">Chg kg</TableHead><TableHead className="r">Sale</TableHead>{d.showCost && <><TableHead className="r">Purchase</TableHead><TableHead className="r">Profit</TableHead></>}<TableHead>Status</TableHead><TableHead>Invoice</TableHead></TableRow></TableHeader>
            <TableBody>
              {d.rows.map((s: any) => {
                const profit = s.purchaseAmount == null ? null : Number(s.taxableAmount) - Number(s.purchaseAmount);
                return (
                  <TableRow key={s.id}>
                    <TableCell>{fmt.date(s.bookingDate)}</TableCell><TableCell><Link href={`/shipments/${s.awbNo}`}>{s.awbNo}</Link></TableCell><TableCell>{s.customer.code}</TableCell><TableCell>{s.service.code}</TableCell>
                    <TableCell>{s.consigneeName}</TableCell><TableCell>{s.destCountry}</TableCell><TableCell className="r">{s.pieces}</TableCell><TableCell className="r">{Number(s.chargeableWeight)}</TableCell><TableCell className="r">{fmt.money(s.taxableAmount)}</TableCell>
                    {d.showCost && <><TableCell className="r">{s.purchaseAmount == null ? '–' : fmt.money(s.purchaseAmount)}</TableCell><TableCell className={`r ${profit !== null && profit < 0 ? 'neg' : ''}`}>{profit === null ? '–' : fmt.money(profit)}</TableCell></>}
                    <TableCell><Badge value={s.status} /></TableCell><TableCell>{s.invoice?.invoiceNo}</TableCell>
                  </TableRow>
                );
              })}
              {!d.rows.length && <TableRow><TableCell colSpan={13} className="muted">No AWBs in this period.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </Card>
      )}
    </Shell>
  );
}
