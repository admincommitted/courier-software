'use client';

import Link from 'next/link';
import { Fragment, type ReactNode, useState } from 'react';
import Shell from '@/components/Shell';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { can, fmt, openFile } from '@/lib/api';

const BUCKETS = ['0-30', '31-60', '61-90', '90+'];

/** ITD Outstanding: filters, unbilled count, debit / credit, balance with and without unbilled, drill-down. */
export default function Outstanding() {
  const [f, setF] = useState<Record<string, string>>({ excludeZero: 'true', excludeNegative: '' });
  const [qs, setQs] = useState('excludeZero=true');
  const { data, error, loading } = useApi<any>(`/accounts/outstanding?${qs}`);
  const companies = useApi<any[]>(can('companies:view') ? '/companies' : null);
  const staff = useApi<any[]>('/staff');
  const hubs = useApi<any[]>('/hubs');
  const TYPES = ['Corporate', 'Retail', 'Franchise', 'Agent', 'E-commerce'].map((x) => ({ code: x, name: x }));
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const act = useAction();
  const set = (k: string) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const check = (k: string) => (e: { target: { checked: boolean } }) => setF({ ...f, [k]: e.target.checked ? 'true' : 'false' });
  const sel = (k: string, label: string, rows: any[] | null | undefined, lbl: (x: any) => string, val: (x: any) => string = (x) => x.id) => (
    <Label>{label}<NativeSelect value={f[k] ?? ''} onChange={set(k)}><option value="">All</option>{rows?.map((x) => <option key={val(x)} value={val(x)}>{lbl(x)}</option>)}</NativeSelect></Label>
  );
  return (
    <Shell title="Outstanding">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Customer outstanding</h1>
        <div className="spacer" />
        {can('accounts:export') && <Button onClick={() => act.run(() => openFile('/reports/outstanding.csv', 'outstanding.csv'))}>Export CSV (ageing)</Button>}
      </div>
      <form className="panel awb-filters" onSubmit={(e) => { e.preventDefault(); setQs(new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString()); }}>
        <div className="row">
          {!!companies.data?.length && sel('companyId', 'Billing company', companies.data, (x) => x.name)}
          {sel('salesmanId', 'Salesman', staff.data, (x) => x.name)}
          {sel('customerType', 'Customer type', TYPES, (x) => x.name, (x) => x.code ?? x.name)}
          {sel('hubId', 'Hub', hubs.data, (x) => x.code)}
          <Label>Status<NativeSelect value={f.active ?? ''} onChange={set('active')}><option value="">All</option><option value="true">Active</option><option value="false">Inactive</option></NativeSelect></Label>
          <Label>Until<Input type="date" value={f.to ?? ''} onChange={set('to')} /></Label>
          <Label className="check"><Input type="checkbox" checked={f.excludeZero === 'true'} onChange={check('excludeZero')} /> Exclude zero</Label>
          <Label className="check"><Input type="checkbox" checked={f.excludeNegative === 'true'} onChange={check('excludeNegative')} /> Exclude negative</Label>
          <Button type="submit" variant="primary">Show</Button>
        </div>
      </form>
      <ErrorBox error={error || act.error} />
      {data && (
        <>
          <div className="grid3" style={{ marginBottom: 12 }}>
            <Kpi label="Balance excl. unbilled" value={data.totals.balance} />
            <Kpi label={<>Unbilled ({data.totals.unbilledCount} AWBs, incl. GST)</>} value={data.totals.unbilled} />
            <Kpi label="Balance incl. unbilled" value={data.totals.exposure} />
          </div>
          <Card>
            <div className="muted" style={{ marginBottom: 6 }}>{loading ? 'Loading…' : `${data.rows.length} customers · as of ${fmt.date(data.asOf)}`}</div>
            <Table>
              <TableHeader>
                <TableRow><TableHead>Customer</TableHead><TableHead>Salesman</TableHead><TableHead className="r">Credit limit</TableHead><TableHead className="r">Unbilled AWBs</TableHead><TableHead className="r">Unbilled</TableHead><TableHead className="r">Debit</TableHead><TableHead className="r">Credit</TableHead><TableHead className="r">Balance incl. unbilled</TableHead><TableHead className="r">Balance excl. unbilled</TableHead>{BUCKETS.map((b) => <TableHead key={b} className="r">{b} days</TableHead>)}<TableHead className="r">On account</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {data.rows.map((r: any) => (
                  <Fragment key={r.customer.id}>
                    <TableRow>
                      <TableCell><Button type="button" variant="link" onClick={() => toggle(r.customer.id)} aria-label="Show invoices">{open.has(r.customer.id) ? '▾' : '▸'}</Button> <Link href={`/accounts/ledger/${r.customer.id}`}>{r.customer.code} · {r.customer.name}</Link></TableCell>
                      <TableCell>{r.salesman ?? ''}</TableCell>
                      <TableCell className="r">{Number(r.customer.creditLimit) ? fmt.money(r.customer.creditLimit) : 'No limit'}</TableCell>
                      <TableCell className="r">{r.unbilledCount || '–'}</TableCell>
                      <TableCell className="r">{fmt.money(r.unbilled)}</TableCell>
                      <TableCell className="r">{fmt.money(r.debit)}</TableCell>
                      <TableCell className="r">{fmt.money(r.credit)}</TableCell>
                      <TableCell className={`r ${r.overLimit ? 'neg' : ''}`}><b>{fmt.money(r.balanceInclUnbilled)}</b>{r.overLimit ? ' · over limit' : ''}</TableCell>
                      <TableCell className="r">{fmt.money(r.balanceExclUnbilled)}</TableCell>
                      {BUCKETS.map((b) => <TableCell key={b} className="r">{Number(r.ageing[b]) ? fmt.money(r.ageing[b]) : '–'}</TableCell>)}
                      <TableCell className="r">{Number(r.onAccount) ? fmt.money(r.onAccount) : '–'}</TableCell>
                    </TableRow>
                    {open.has(r.customer.id) && <Drill id={r.customer.id} />}
                  </Fragment>
                ))}
                {!data.rows.length && <TableRow><TableCell colSpan={14} className="muted">Nothing outstanding.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </Shell>
  );
}

function Drill({ id }: { id: string }) {
  const { data } = useApi<any>(`/accounts/customers/${id}/outstanding`);
  const inv = data?.rows?.[0]?.invoices ?? [];
  return (
    <TableRow className="drill">
      <TableCell colSpan={14}>
        {!data ? 'Loading…' : !inv.length ? <span className="muted">No open invoices.</span> : (
          <Table>
            <TableHeader><TableRow><TableHead>Invoice</TableHead><TableHead>Date</TableHead><TableHead className="r">Overdue days</TableHead><TableHead className="r">Total</TableHead><TableHead className="r">Received</TableHead><TableHead className="r">Adjusted</TableHead><TableHead className="r">Outstanding</TableHead></TableRow></TableHeader>
            <TableBody>{inv.map((o: any) => (
              <TableRow key={o.id}><TableCell>{o.invoiceNo}</TableCell><TableCell>{fmt.date(o.invoiceDate)}</TableCell><TableCell className="r">{Math.max(0, Math.floor((Date.now() - new Date(o.invoiceDate).getTime()) / 86_400_000))}</TableCell><TableCell className="r">{fmt.money(o.total)}</TableCell><TableCell className="r">{fmt.money(o.received)}</TableCell><TableCell className="r">{fmt.money(o.adjustments)}</TableCell><TableCell className="r"><b>{fmt.money(o.outstanding)}</b></TableCell></TableRow>
            ))}</TableBody>
          </Table>
        )}
      </TableCell>
    </TableRow>
  );
}

/** One total tile (balance / unbilled). */
function Kpi({ label, value }: { label: ReactNode; value: unknown }) {
  return <Card className="kpi"><div className="muted">{label}</div><b>₹ {fmt.money(value)}</b></Card>;
}
