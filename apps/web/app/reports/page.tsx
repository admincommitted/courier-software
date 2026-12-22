'use client';

import { useState } from 'react';
import ReportTabs from '@/components/ReportTabs';
import Shell from '@/components/Shell';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { can, fmt, openFile } from '@/lib/api';
import { istToday, monthStart, qs } from '@/lib/reports';

const GROUPS: [string, string][] = [['day', 'Day'], ['month', 'Month'], ['customer', 'Customer'], ['service', 'Service'], ['vendor', 'Vendor'], ['destination', 'Destination country'], ['hub', 'Hub'], ['status', 'Status']];

export default function Mis() {
  const [f, setF] = useState({ from: monthStart(), to: istToday(), groupBy: 'day', customerId: '', serviceId: '', invoiced: '' });
  const query = qs(f);
  const r = useApi<any>(`/reports/mis?${query}`);
  const customers = useApi<{ items: any[] }>('/customers?pageSize=500');
  const services = useApi<any[]>('/services');
  const act = useAction();
  const d = r.data;
  const max = d ? Math.max(1, ...d.rows.map((x: any) => Number(x.sale))) : 1;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  return (
    <Shell title="MIS">
      <h1>Reports</h1>
      <ReportTabs />
      <Card className="row">
        <Label>From<Input type="date" value={f.from} onChange={set('from')} /></Label>
        <Label>To<Input type="date" value={f.to} onChange={set('to')} /></Label>
        <Label>Group by<NativeSelect value={f.groupBy} onChange={set('groupBy')}>{GROUPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Label>
        <Label>Customer<NativeSelect value={f.customerId} onChange={set('customerId')}><option value="">All</option>{customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>
        <Label>Service<NativeSelect value={f.serviceId} onChange={set('serviceId')}><option value="">All</option>{services.data?.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}</NativeSelect></Label>
        <Label>Billing<NativeSelect value={f.invoiced} onChange={set('invoiced')}><option value="">All</option><option value="false">Not invoiced</option><option value="true">Invoiced</option></NativeSelect></Label>
        <div className="spacer" />
        {can('reports:export') && <Button onClick={() => act.run(() => openFile(`/reports/mis.csv?${query}`, `mis-${f.groupBy}-${f.from}-${f.to}.csv`))}>Export CSV</Button>}
      </Card>
      <ErrorBox error={r.error || act.error} />
      {d && (
        <>
          <div className={d.showCost ? 'grid4' : 'grid3'} style={{ marginBottom: 16 }}>
            <Card className="kpi"><span className="muted">AWBs</span><b>{d.total.awbs}</b></Card>
            <Card className="kpi"><span className="muted">Chargeable weight</span><b>{Number(d.total.chargeableWeight).toLocaleString('en-IN')} kg</b></Card>
            <Card className="kpi"><span className="muted">Sale (excl. GST)</span><b>₹ {fmt.money(d.total.sale)}</b></Card>
            {d.showCost && <Card className="kpi"><span className="muted">Profit · margin</span><b className={Number(d.total.profit) < 0 ? 'neg' : ''}>₹ {fmt.money(d.total.profit)} · {d.total.marginPct}%</b></Card>}
          </div>
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{GROUPS.find(([v]) => v === d.groupBy)?.[1]}</TableHead><TableHead className="r">AWBs</TableHead><TableHead className="r">Pieces</TableHead><TableHead className="r">Actual kg</TableHead><TableHead className="r">Chargeable kg</TableHead><TableHead className="r" style={{ width: 200 }}>Sale (excl. GST)</TableHead>
                  {d.showCost && <><TableHead className="r">Purchase</TableHead><TableHead className="r">Profit</TableHead><TableHead className="r">Margin</TableHead></>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {d.rows.map((x: any) => (
                  <TableRow key={x.key}>
                    <TableCell>{d.groupBy === 'day' ? fmt.date(x.key) : x.label}</TableCell>
                    <TableCell className="r">{x.awbs}</TableCell><TableCell className="r">{x.pieces}</TableCell><TableCell className="r">{Number(x.actualWeight)}</TableCell><TableCell className="r">{Number(x.chargeableWeight)}</TableCell>
                    <TableCell className="r">{fmt.money(x.sale)}<div className="bar" style={{ width: `${(Number(x.sale) / max) * 100}%`, marginLeft: 'auto' }} /></TableCell>
                    {d.showCost && <><TableCell className="r">{fmt.money(x.purchase)}{x.noCost ? <span className="muted" title="AWBs without purchase cost"> ({x.noCost} no cost)</span> : null}</TableCell><TableCell className={`r ${Number(x.profit) < 0 ? 'neg' : ''}`}>{fmt.money(x.profit)}</TableCell><TableCell className="r">{x.marginPct}%</TableCell></>}
                  </TableRow>
                ))}
                {!d.rows.length && <TableRow><TableCell colSpan={9} className="muted">No AWBs in this period.</TableCell></TableRow>}
                {d.rows.length > 1 && (
                  <TableRow className="total">
                    <TableCell>Total</TableCell><TableCell className="r">{d.total.awbs}</TableCell><TableCell className="r">{d.total.pieces}</TableCell><TableCell className="r">{Number(d.total.actualWeight)}</TableCell><TableCell className="r">{Number(d.total.chargeableWeight)}</TableCell><TableCell className="r">{fmt.money(d.total.sale)}</TableCell>
                    {d.showCost && <><TableCell className="r">{fmt.money(d.total.purchase)}</TableCell><TableCell className="r">{fmt.money(d.total.profit)}</TableCell><TableCell className="r">{d.total.marginPct}%</TableCell></>}
                  </TableRow>
                )}
              </TableBody>
            </Table>
            {d.showCost && d.total.noCost > 0 && <p className="muted" style={{ marginBottom: 0 }}>{d.total.noCost} AWBs have no purchase cost yet, so their profit shows the full sale.</p>}
          </Card>
        </>
      )}
    </Shell>
  );
}
