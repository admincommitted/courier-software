'use client';

import { useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import { Button, ButtonLink, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt, openFile } from '@/lib/api';
import { istToday, monthStart, qs } from '@/lib/reports';

const KINDS = [
  ['invoices', 'Sales invoices'],
  ['notes', 'Credit / debit notes'],
  ['receipts', 'Receipts'],
  ['bills', 'Vendor bills'],
  ['payments', 'Vendor payments'],
] as const;

export default function TallyExport() {
  const companies = useApi<any[]>('/companies');
  const [f, setF] = useState({ companyId: '', from: monthStart(), to: istToday(), onlyNew: true });
  const [kinds, setKinds] = useState<string[]>(KINDS.map(([k]) => k));
  const [preview, setPreview] = useState<any | null>(null);
  const [done, setDone] = useState<any | null>(null);
  const history = useApi<any[]>('/tally/exports');
  const act = useAction();
  useEffect(() => { if (!f.companyId && companies.data?.length) setF((x) => ({ ...x, companyId: companies.data![0].id })); }, [companies.data, f.companyId]);
  const query = { ...f, onlyNew: String(f.onlyNew), kinds: kinds.join(',') };
  const change = (patch: Partial<typeof f>) => { setF({ ...f, ...patch }); setPreview(null); setDone(null); };

  const load = () => act.run(async () => { setDone(null); setPreview(await api(`/tally/preview?${qs(query)}`)); });
  const exportNow = () => act.run(async () => {
    const r = await api('/tally/exports', { body: { ...f, kinds } });
    setDone(r);
    setPreview(null);
    await history.reload();
    await openFile(`/tally/exports/${r.id}/download`, `tally-vouchers-${f.from}-to-${f.to}.xml`);
  });
  const total = preview ? Object.values(preview.counts).reduce((t: number, c: any) => t + c.count, 0) : 0;

  return (
    <Shell title="Tally export">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Tally export</h1>
        <div className="spacer" />
        <ButtonLink href="/tally/settings">Ledger names</ButtonLink>
        {f.companyId && <Button onClick={() => act.run(() => openFile(`/tally/masters/${f.companyId}`, 'tally-party-ledgers.xml'))}>Party ledgers file</Button>}
      </div>
      <ErrorBox error={act.error || companies.error} />
      <Card>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <Label>Company<NativeSelect value={f.companyId} onChange={(e) => change({ companyId: e.target.value })}>{companies.data?.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>
          <Label>From<Input type="date" value={f.from} onChange={(e) => change({ from: e.target.value })} /></Label>
          <Label>To<Input type="date" value={f.to} onChange={(e) => change({ to: e.target.value })} /></Label>
          <Label style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Input type="checkbox" checked={f.onlyNew} onChange={(e) => change({ onlyNew: e.target.checked })} />Only entries not sent to Tally yet</Label>
          <div className="spacer" />
          <Button variant="primary" disabled={act.busy || !f.companyId || !kinds.length} onClick={load}>Preview</Button>
        </div>
        <div className="row" style={{ marginTop: 10, gap: 16 }}>
          {KINDS.map(([k, label]) => (
            <Label key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, color: 'var(--text)' }}>
              <Input type="checkbox" checked={kinds.includes(k)} onChange={(e) => { setKinds(e.target.checked ? [...kinds, k] : kinds.filter((x) => x !== k)); setPreview(null); }} />{label}
            </Label>
          ))}
        </div>
      </Card>

      {done && (
        <Card style={{ background: '#e9f7ef', borderColor: '#b7e2c6' }}>
          <b>{done.vouchers} vouchers exported.</b> The XML file is downloading. In Tally: Gateway → Import → Vouchers, and pick this file. These entries won’t come again with “only new” ticked.
          {done.warnings?.length > 0 && <div className="muted" style={{ marginTop: 6 }}>{done.warnings.join(' ')}</div>}
        </Card>
      )}

      {preview && (
        <>
          <div className="grid4" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', marginBottom: 16 }}>
            {KINDS.map(([k, label]) => (
              <Card key={k} className="kpi" style={{ opacity: kinds.includes(k) ? 1 : 0.45 }}>
                <span className="muted">{label}</span>
                <b style={{ fontSize: 18 }}>{preview.counts[k].count}</b>
                <span className="muted">₹ {fmt.money(preview.counts[k].amount)}</span>
              </Card>
            ))}
          </div>
          {preview.issues.length > 0 && <ul className="checks" style={{ marginBottom: 16 }}>{preview.issues.map((i: string) => <li key={i} className={i.includes('balance') ? 'error' : 'warning'}>{i}</li>)}</ul>}
          <Card>
            <div className="row" style={{ marginBottom: 10 }}>
              <h3 className="sec-title" style={{ margin: 0 }}>Vouchers ({total})</h3>
              <div className="spacer" />
              {can('accounts:export') && <Button variant="primary" disabled={act.busy || !total} onClick={exportNow}>{act.busy ? 'Working…' : `Export ${total} vouchers to XML`}</Button>}
            </div>
            <Table>
              <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Type</TableHead><TableHead>No.</TableHead><TableHead>Party</TableHead><TableHead>Ledger</TableHead><TableHead className="r">Debit</TableHead><TableHead className="r">Credit</TableHead></TableRow></TableHeader>
              <TableBody>
                {preview.vouchers.map((v: any, i: number) =>
                  v.lines.map((l: any, j: number) => (
                    <TableRow key={`${i}-${j}`} style={j === 0 ? { borderTop: '2px solid #dfe7ef' } : undefined}>
                      <TableCell>{j === 0 && fmt.date(v.date)}</TableCell>
                      <TableCell>{j === 0 && v.type}</TableCell>
                      <TableCell>{j === 0 && <b>{v.number}</b>}</TableCell>
                      <TableCell>{j === 0 && v.party}</TableCell>
                      <TableCell>{l.ledger}</TableCell>
                      <TableCell className="r">{l.debit && fmt.money(l.debit)}</TableCell>
                      <TableCell className="r">{l.credit && fmt.money(l.credit)}</TableCell>
                    </TableRow>
                  )),
                )}
                {!preview.vouchers.length && <TableRow><TableCell colSpan={7} className="muted">Nothing to export for this period.</TableCell></TableRow>}
              </TableBody>
            </Table>
            {preview.more > 0 && <p className="muted">…and {preview.more} more vouchers (all are in the file).</p>}
          </Card>
        </>
      )}

      <Card>
        <h3 className="sec-title">Earlier exports</h3>
        <Table>
          <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Company</TableHead><TableHead>Period</TableHead><TableHead>Entries</TableHead><TableHead>By</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {history.data?.map((r) => (
              <TableRow key={r.id}>
                <TableCell>{fmt.dateTime(r.createdAt)}</TableCell>
                <TableCell>{r.company}</TableCell>
                <TableCell>{fmt.date(r.fromDate)} – {fmt.date(r.toDate)}{!r.onlyNew && <span className="muted"> (all)</span>}</TableCell>
                <TableCell>{KINDS.filter(([k]) => r.counts[k]?.count).map(([k, l]) => `${r.counts[k].count} ${l.toLowerCase()}`).join(', ')}</TableCell>
                <TableCell>{r.by}</TableCell>
                <TableCell><Button variant="link" onClick={() => act.run(() => openFile(`/tally/exports/${r.id}/download`, `tally-${r.id}.xml`))}>Download again</Button></TableCell>
              </TableRow>
            ))}
            {history.data && !history.data.length && <TableRow><TableCell colSpan={6} className="muted">No exports yet.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
