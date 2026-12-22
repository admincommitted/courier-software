'use client';

import { useState } from 'react';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { openFile } from '@/lib/api';
import { istToday, monthStart, qs } from '@/lib/reports';

const DATE_FIELDS: [string, string][] = [['booking', 'Booking date'], ['invoice', 'Invoice date'], ['delivery', 'Delivery date'], ['inscan', 'In-scan date'], ['appointment', 'Appointment date']];

/**
 * Runs a saved report (ITD custom report page): date range + usual filters, paged table with
 * totals of number columns, CSV export of every row. `base` is /report-builder/reports or /portal/reports.
 */
export default function ReportRunner({ base, id, portal = false, canExport = true }: { base: string; id: string; portal?: boolean; canExport?: boolean }) {
  const [f, setF] = useState({ from: monthStart(), to: istToday(), dateField: 'booking', customerId: '', serviceId: '', hubId: '', destCountry: '', awb: '' });
  const [applied, setApplied] = useState(f);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const query = qs({ ...applied, page: String(page), pageSize: String(pageSize) });
  const r = useApi<any>(id ? `${base}/${id}/run?${query}` : null);
  const customers = useApi<{ items: any[] }>(portal ? null : '/customers?pageSize=500');
  const services = useApi<any[]>(portal ? null : '/services');
  const hubs = useApi<any[]>(portal ? null : '/hubs');
  const act = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const d = r.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;
  const cell = (v: unknown, num: boolean) => (v === null || v === undefined || v === '' ? '' : num ? Number(v).toLocaleString('en-IN', { maximumFractionDigits: 3 }) : String(v));

  return (
    <>
      <form className="panel row compact" onSubmit={(e) => { e.preventDefault(); setPage(1); setApplied(f); }}>
        <Label>Date on<NativeSelect value={f.dateField} onChange={set('dateField')}>{DATE_FIELDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Label>
        <Label>From<Input type="date" value={f.from} onChange={set('from')} required /></Label>
        <Label>To<Input type="date" value={f.to} onChange={set('to')} required /></Label>
        {!portal && <Label>Customer<NativeSelect value={f.customerId} onChange={set('customerId')}><option value="">All</option>{customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>}
        {!portal && <Label>Service<NativeSelect value={f.serviceId} onChange={set('serviceId')}><option value="">All</option>{services.data?.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}</NativeSelect></Label>}
        {!portal && <Label>Hub<NativeSelect value={f.hubId} onChange={set('hubId')}><option value="">All</option>{hubs.data?.map((h) => <option key={h.id} value={h.id}>{h.code}</option>)}</NativeSelect></Label>}
        <Label>Destination<Input value={f.destCountry} onChange={set('destCountry')} maxLength={2} placeholder="US" style={{ width: 70 }} /></Label>
        <Label style={{ flex: 1, minWidth: 200 }}>AWB / forwarding no. (many: comma or space)<Input value={f.awb} onChange={set('awb')} /></Label>
        <Button variant="primary" type="submit" disabled={r.loading}>{r.loading ? 'Loading…' : 'Show'}</Button>
        {canExport && <Button type="button" onClick={() => act.run(() => openFile(`${base}/${id}/run.csv?${qs(applied)}`, `${(d?.report.name ?? 'report').replace(/\W+/g, '-')}-${applied.from}-${applied.to}.csv`))}>Export CSV</Button>}
      </form>
      <ErrorBox error={r.error || act.error} />
      {d && (
        <Card>
          <div className="row" style={{ marginBottom: 8 }}>
            <b>{d.report.name}</b><span className="muted">{d.total.toLocaleString('en-IN')} AWBs</span>
            <div className="spacer" />
            <Label className="check-inline">Rows<NativeSelect value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}>{[50, 100, 250, 500].map((n) => <option key={n}>{n}</option>)}</NativeSelect></Label>
            <Button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Prev</Button>
            <span className="muted">Page {page} / {pages}</span>
            <Button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next ›</Button>
          </div>
          <div className="table-scroll">
            <Table className="dense">
              <TableHeader><TableRow><TableHead className="r">#</TableHead>{d.columns.map((c: any) => <TableHead key={c.key} className={c.num ? 'r' : ''}>{c.label}</TableHead>)}</TableRow></TableHeader>
              <TableBody>
                {d.rows.map((row: unknown[], i: number) => (
                  <TableRow key={i}><TableCell className="r muted">{(page - 1) * d.pageSize + i + 1}</TableCell>{row.map((v, j) => <TableCell key={j} className={d.columns[j].num ? 'r' : ''}>{cell(v, d.columns[j].num)}</TableCell>)}</TableRow>
                ))}
                {!d.rows.length && <TableRow><TableCell colSpan={d.columns.length + 1} className="muted">No AWBs for these filters.</TableCell></TableRow>}
              </TableBody>
              {d.rows.length > 0 && d.totals.some((t: unknown) => t !== null) && (
                <TableFooter><TableRow><TableCell>Page total</TableCell>{d.totals.map((t: number | null, j: number) => <TableCell key={j} className="r">{t === null ? '' : cell(t, true)}</TableCell>)}</TableRow></TableFooter>
              )}
            </Table>
          </div>
        </Card>
      )}
    </>
  );
}
