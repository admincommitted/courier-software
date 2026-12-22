'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, ButtonLink, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';
import { label, localInput, MODES } from '@/lib/crm';

const NEXT_STAGES = ['CONTACTED', 'QUOTED', 'NEGOTIATION'];

export default function InquiryPage() {
  const { id } = useParams<{ id: string }>();
  const { data: i, error, setData, reload } = useApi<any>(`/inquiries/${id}`);
  const companies = useApi<any[]>(can('companies:view') ? '/companies' : null);
  const [note, setNote] = useState<string | null>(null);
  const [fu, setFu] = useState({ dueAt: localInput(new Date(Date.now() + 86_400_000)), mode: 'CALL', purpose: '' });
  const [done, setDone] = useState<{ id: string; outcome: string; next: boolean; dueAt: string; mode: string; purpose: string } | null>(null);
  const [conv, setConv] = useState<{ code: string; billingCompanyId: string; creditLimit: string; gstin: string; address: string } | null>(null);
  const act = useAction();
  if (!i) return <Shell><ErrorBox error={error} /></Shell>;
  const closed = i.status === 'WON' || i.status === 'LOST';
  const patch = (body: Record<string, unknown>) => act.run(async () => setData(await api(`/inquiries/${i.id}`, { method: 'PATCH', body })));

  async function plan(e: FormEvent) {
    e.preventDefault();
    if (await act.run(() => api('/follow-ups', { body: { inquiryId: i.id, ...fu, dueAt: new Date(fu.dueAt).toISOString() } }))) { setFu({ ...fu, purpose: '' }); void reload(); }
  }
  async function markDone(e: FormEvent) {
    e.preventDefault();
    if (!done) return;
    const body = { outcome: done.outcome, next: done.next ? { dueAt: new Date(done.dueAt).toISOString(), mode: done.mode, purpose: done.purpose } : undefined };
    if (await act.run(() => api(`/follow-ups/${done.id}/done`, { body }))) { setDone(null); void reload(); }
  }
  async function convert(e: FormEvent) {
    e.preventDefault();
    if (!conv) return;
    const body = { code: conv.code, creditLimit: Number(conv.creditLimit || 0), billingCompanyId: conv.billingCompanyId || undefined, gstin: conv.gstin || undefined, address: conv.address || undefined };
    const r = await act.run(() => api(`/inquiries/${i.id}/convert`, { body }));
    if (r) { setData(r.inquiry); setConv(null); }
  }

  return (
    <Shell title={i.inquiryNo}>
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>{i.companyName}</h1>
        <Badge value={i.status} />
        <span className="muted">{i.inquiryNo} · {label(i.source)} · {fmt.date(i.createdAt)}</span>
        <div className="spacer" />
        {!closed && can('customers:create') && <Button variant="primary" onClick={() => setConv({ code: '', billingCompanyId: '', creditLimit: '0', gstin: '', address: '' })}>Won · convert to customer</Button>}
        {i.customer && <ButtonLink href={`/accounts/ledger/${i.customer.id}`}>Customer {i.customer.code}</ButtonLink>}
      </div>
      <ErrorBox error={act.error} />
      {conv && (
        <form className="panel" onSubmit={convert}>
          <h2>Create customer from this inquiry</h2>
          <div className="row">
            <Label>Customer code<Input value={conv.code} onChange={(e) => setConv({ ...conv, code: e.target.value.toUpperCase() })} required /></Label>
            <Label>Billing company<NativeSelect value={conv.billingCompanyId} onChange={(e) => setConv({ ...conv, billingCompanyId: e.target.value })}><option value="">— default —</option>{companies.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Label>
            <Label>Credit limit ₹<Input type="number" min="0" value={conv.creditLimit} onChange={(e) => setConv({ ...conv, creditLimit: e.target.value })} /></Label>
            <Label>GSTIN<Input value={conv.gstin} onChange={(e) => setConv({ ...conv, gstin: e.target.value.toUpperCase() })} /></Label>
            <Label style={{ flex: 1 }}>Address<Input value={conv.address} onChange={(e) => setConv({ ...conv, address: e.target.value })} /></Label>
            <Button type="submit" variant="primary" disabled={act.busy}>Create customer</Button><Button type="button" onClick={() => setConv(null)}>Cancel</Button>
          </div>
          <p className="muted">Name, contact, phone, email, city and state come from the inquiry. Add a rate contract for the new customer before the first booking.</p>
        </form>
      )}
      <div className="grid2">
        <Card className="kv">
          <div>Contact</div><div>{i.contactName} · {i.phone}{i.email ? ` · ${i.email}` : ''}</div>
          <div>Location</div><div>{[i.city, i.state].filter(Boolean).join(', ') || '–'}</div>
          <div>Destinations</div><div>{i.destinations.join(', ') || '–'}</div>
          <div>Volume</div><div>{i.monthlyShipments ?? '–'} shipments / month{i.expectedRevenue ? ` · ₹ ${fmt.money(i.expectedRevenue)} / month` : ''}</div>
          <div>Sales person</div><div>{i.assignedTo?.name ?? '–'}</div>
          {i.requirement && <><div>Requirement</div><div style={{ whiteSpace: 'pre-wrap' }}>{i.requirement}</div></>}
          {i.lostReason && <><div>Lost because</div><div>{i.lostReason}</div></>}
        </Card>
        <Card>
          <h2>Stage</h2>
          {closed ? <p>{i.status === 'WON' ? `Converted on ${fmt.date(i.convertedAt)}.` : 'Marked lost.'}</p> : can('crm:update') && (
            <>
              <div className="row">
                {NEXT_STAGES.filter((s) => s !== i.status).map((s) => <Button key={s} disabled={act.busy} onClick={() => patch({ status: s, ...(note !== null ? { quotedNote: note } : {}) })}>{label(s)}</Button>)}
                <Button variant="danger" disabled={act.busy} onClick={() => { const r = window.prompt('Why was it lost? (rate, service, no response…)'); if (r) void patch({ status: 'LOST', lostReason: r }); }}>Lost</Button>
              </div>
              <Label style={{ marginTop: 10 }}>Quote / notes<Textarea rows={3} value={note ?? i.quotedNote ?? ''} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== null && note !== (i.quotedNote ?? '') && patch({ quotedNote: note })} /></Label>
            </>
          )}
        </Card>
      </div>
      <Card>
        <h2>Follow-ups</h2>
        <Table>
          <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Mode</TableHead><TableHead>Purpose</TableHead><TableHead>Outcome</TableHead><TableHead>By</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {i.followUps.map((f: any) => (
              <TableRow key={f.id}>
                <TableCell className={!f.doneAt && new Date(f.dueAt) < new Date() ? 'overdue' : ''}>{fmt.dateTime(f.dueAt)}</TableCell><TableCell>{f.mode}</TableCell><TableCell>{f.purpose}</TableCell>
                <TableCell>{f.outcome ?? ''}</TableCell><TableCell>{f.assignedTo.name}</TableCell>
                <TableCell>{f.doneAt ? <Badge value="DONE" /> : <Button variant="link" onClick={() => setDone({ id: f.id, outcome: '', next: true, dueAt: localInput(new Date(Date.now() + 2 * 86_400_000)), mode: 'CALL', purpose: '' })}>Mark done</Button>}</TableCell>
              </TableRow>
            ))}
            {!i.followUps.length && <TableRow><TableCell colSpan={6} className="muted">No follow-ups yet.</TableCell></TableRow>}
          </TableBody>
        </Table>
        {done && (
          <form className="panel" style={{ marginTop: 10, background: '#f6f9fc' }} onSubmit={markDone}>
            <Label>What happened?<Input value={done.outcome} onChange={(e) => setDone({ ...done, outcome: e.target.value })} required minLength={2} /></Label>
            <div className="row" style={{ marginTop: 8 }}>
              <Label style={{ flexDirection: 'row', alignItems: 'center' }}><Input type="checkbox" checked={done.next} onChange={(e) => setDone({ ...done, next: e.target.checked })} /> Plan the next one</Label>
              {done.next && <>
                <Label>When<Input type="datetime-local" value={done.dueAt} onChange={(e) => setDone({ ...done, dueAt: e.target.value })} /></Label>
                <Label>Mode<NativeSelect value={done.mode} onChange={(e) => setDone({ ...done, mode: e.target.value })}>{MODES.map((m) => <option key={m}>{m}</option>)}</NativeSelect></Label>
                <Label style={{ flex: 1 }}>Purpose<Input value={done.purpose} onChange={(e) => setDone({ ...done, purpose: e.target.value })} required /></Label>
              </>}
              <Button type="submit" variant="primary" disabled={act.busy}>Save</Button><Button type="button" onClick={() => setDone(null)}>Cancel</Button>
            </div>
          </form>
        )}
        {!closed && can('crm:create') && !done && (
          <form className="row" style={{ marginTop: 10 }} onSubmit={plan}>
            <Label>When<Input type="datetime-local" value={fu.dueAt} onChange={(e) => setFu({ ...fu, dueAt: e.target.value })} required /></Label>
            <Label>Mode<NativeSelect value={fu.mode} onChange={(e) => setFu({ ...fu, mode: e.target.value })}>{MODES.map((m) => <option key={m}>{m}</option>)}</NativeSelect></Label>
            <Label style={{ flex: 1 }}>Purpose<Input value={fu.purpose} onChange={(e) => setFu({ ...fu, purpose: e.target.value })} required minLength={2} placeholder="e.g. share rate card" /></Label>
            <Button type="submit" disabled={act.busy}>Plan follow-up</Button>
          </form>
        )}
      </Card>
    </Shell>
  );
}
