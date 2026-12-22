'use client';

import Link from 'next/link';
import { useState } from 'react';
import Shell from '@/components/Shell';
import { EInvoiceBadge, STATE_LABEL } from '@/components/EInvoicePanel';
import { Badge, Button, ButtonLink, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

const STATES = ['PENDING', 'FAILED', 'GENERATED', 'CANCELLED', 'NOT_APPLICABLE'];
const day = (d: Date) => d.toISOString().slice(0, 10);

/** E-invoice register: every invoice and note in the period with its IRN state; bulk generate. */
export default function EInvoiceRegister() {
  const [from, setFrom] = useState(day(new Date(Date.now() - 30 * 86_400_000)));
  const [to, setTo] = useState(day(new Date()));
  const [state, setState] = useState('');
  const { data, error, reload } = useApi<any>(`/einvoice?from=${from}&to=${to}${state ? `&state=${state}` : ''}`);
  const [pick, setPick] = useState<Record<string, boolean>>({});
  const [result, setResult] = useState<any>(null);
  const act = useAction();
  const key = (r: any) => `${r.kind}:${r.id}`;
  const picked = data?.rows.filter((r: any) => pick[key(r)]) ?? [];
  const canPick = (r: any) => ['PENDING', 'FAILED'].includes(r.state);

  async function bulk() {
    const r = await act.run(() => api('/einvoice/bulk-generate', { body: { docs: picked.map((x: any) => ({ kind: x.kind, id: x.id })) } }));
    if (r) { setResult(r); setPick({}); await reload(); }
  }

  return (
    <Shell title="E-invoice register">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>E-invoice register</h1>
        {data?.mode === 'SANDBOX' && <Badge value="ON_HOLD">Sandbox mode</Badge>}
        <div className="spacer" />
        {can('companies:update') && <ButtonLink href="/einvoice/settings">Settings</ButtonLink>}
      </div>
      <ErrorBox error={error || act.error} />
      <div className="einv-tiles">
        {STATES.map((s) => (
          <Button key={s} type="button" className={`einv-tile ${state === s ? 'on' : ''}`} onClick={() => setState(state === s ? '' : s)}>
            <span className="muted">{STATE_LABEL[s]}</span><b>{data?.summary?.[s] ?? 0}</b>
          </Button>
        ))}
      </div>
      <Card>
        <div className="row tab-form">
          <Label>From<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Label>
          <Label>To<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Label>
          <div className="spacer" />
          {can('invoice:einvoice') && <Button variant="primary" disabled={act.busy || !picked.length} onClick={bulk}>Generate IRN for {picked.length || ''} selected</Button>}
        </div>
        {result && <p className={result.failed ? 'error' : 'muted'}>{result.ok} generated{result.failed ? `, ${result.failed} failed: ${result.results.filter((r: any) => !r.ok).map((r: any) => r.error).join(' | ')}` : ''}</p>}
        <Table>
          <TableHeader><TableRow>
            <TableHead><Input type="checkbox" checked={!!data?.rows.filter(canPick).length && data.rows.filter(canPick).every((r: any) => pick[key(r)])} onChange={(e) => setPick(Object.fromEntries((data?.rows ?? []).filter(canPick).map((r: any) => [key(r), e.target.checked])))} /></TableHead>
            <TableHead>Type</TableHead><TableHead>Doc no.</TableHead><TableHead>Date</TableHead><TableHead>Customer</TableHead><TableHead>GSTIN</TableHead><TableHead className="r">Total</TableHead><TableHead>State</TableHead><TableHead>IRN / ack no.</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {data?.rows.map((r: any) => (
              <TableRow key={key(r)}>
                <TableCell>{canPick(r) && <Input type="checkbox" checked={!!pick[key(r)]} onChange={(e) => setPick({ ...pick, [key(r)]: e.target.checked })} />}</TableCell>
                <TableCell>{r.docType}</TableCell>
                <TableCell>{r.kind === 'invoice' ? <Link href={`/invoices/${r.id}`}>{r.docNo}</Link> : r.docNo}</TableCell>
                <TableCell>{fmt.date(r.date)}</TableCell>
                <TableCell>{r.customer.code} · {r.customer.name}</TableCell>
                <TableCell className="mono">{r.customer.gstin ?? '–'}</TableCell>
                <TableCell className="r">{fmt.money(r.total)}</TableCell>
                <TableCell><EInvoiceBadge state={r.state} />{r.reason && r.state !== 'NOT_APPLICABLE' && <div className="muted small">{r.reason}</div>}</TableCell>
                <TableCell className="mono small">{r.irn ? `${r.irn.slice(0, 16)}… · ${r.ackNo}` : ''}</TableCell>
              </TableRow>
            ))}
            {data && !data.rows.length && <TableRow><TableCell colSpan={9} className="muted">No documents in this period.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
