'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, ButtonLink, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';
import { label, SOURCES, STAGES } from '@/lib/crm';

const blank = () => ({ source: 'PHONE', companyName: '', contactName: '', phone: '', email: '', city: '', state: '', destinations: '', monthlyShipments: '', expectedRevenue: '', requirement: '', assignedToId: '' });

function Inquiries() {
  const router = useRouter();
  const sp = useSearchParams();
  const status = sp.get('status') ?? 'NEW,CONTACTED,QUOTED,NEGOTIATION';
  const list = useApi<any[]>(`/inquiries?status=${status}`);
  const staff = useApi<any[]>('/staff');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(blank());
  const act = useAction();

  async function save(e: FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ''));
    body.destinations = f.destinations.split(/[ ,]+/).filter(Boolean);
    const r = await act.run(() => api('/inquiries', { body }));
    if (r) router.push(`/inquiries/${r.id}`);
  }

  const tabs: [string, string][] = [['Open', 'NEW,CONTACTED,QUOTED,NEGOTIATION'], ...STAGES.map((s) => [label(s), s] as [string, string])];
  return (
    <Shell title="Sales inquiries">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Sales inquiries</h1>
        <div className="spacer" />
        {can('crm:create') && <Button variant="primary" onClick={() => setOpen(!open)}>{open ? 'Close form' : 'New inquiry'}</Button>}
      </div>
      {open && (
        <form className="panel" onSubmit={save}>
          <h2>New inquiry</h2>
          <div className="row">
            <Label>Company<Input value={f.companyName} onChange={(e) => setF({ ...f, companyName: e.target.value })} required /></Label>
            <Label>Contact person<Input value={f.contactName} onChange={(e) => setF({ ...f, contactName: e.target.value })} required /></Label>
            <Label>Phone<Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required minLength={5} /></Label>
            <Label>Email<Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Label>
            <Label>City<Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Label>
            <Label>State<Input value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} /></Label>
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <Label>Source<NativeSelect value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>{SOURCES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</NativeSelect></Label>
            <Label>Destinations<Input value={f.destinations} onChange={(e) => setF({ ...f, destinations: e.target.value.toUpperCase() })} placeholder="AU, NZ, US" /></Label>
            <Label>Shipments / month<Input type="number" min="0" value={f.monthlyShipments} onChange={(e) => setF({ ...f, monthlyShipments: e.target.value })} /></Label>
            <Label>Expected ₹ / month<Input type="number" min="0" value={f.expectedRevenue} onChange={(e) => setF({ ...f, expectedRevenue: e.target.value })} /></Label>
            <Label>Sales person<NativeSelect value={f.assignedToId} onChange={(e) => setF({ ...f, assignedToId: e.target.value })}><option value="">— me —</option>{staff.data?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect></Label>
          </div>
          <Label style={{ marginTop: 8 }}>Requirement<Textarea rows={2} value={f.requirement} onChange={(e) => setF({ ...f, requirement: e.target.value })} /></Label>
          <ErrorBox error={act.error} />
          <Button type="submit" variant="primary" style={{ marginTop: 8 }} disabled={act.busy}>Save inquiry</Button>
        </form>
      )}
      <Card>
        <div className="row" style={{ marginBottom: 10 }}>
          {tabs.map(([l, v]) => <ButtonLink key={v} variant={status === v ? 'on' : 'default'} href={`/inquiries?status=${v}`}>{l}</ButtonLink>)}
        </div>
        <ErrorBox error={list.error} />
        <Table>
          <TableHeader><TableRow><TableHead>Inquiry</TableHead><TableHead>Date</TableHead><TableHead>Company</TableHead><TableHead>Contact</TableHead><TableHead>City</TableHead><TableHead>Dest.</TableHead><TableHead className="r">₹ / month</TableHead><TableHead>Sales person</TableHead><TableHead>Next follow-up</TableHead><TableHead>Stage</TableHead></TableRow></TableHeader>
          <TableBody>
            {list.data?.map((i) => {
              const next = i.followUps[0];
              return (
                <TableRow key={i.id}>
                  <TableCell><Link href={`/inquiries/${i.id}`}>{i.inquiryNo}</Link></TableCell><TableCell>{fmt.date(i.createdAt)}</TableCell><TableCell>{i.companyName}</TableCell>
                  <TableCell>{i.contactName}<div className="muted">{i.phone}</div></TableCell><TableCell>{i.city}</TableCell><TableCell>{i.destinations.join(', ')}</TableCell>
                  <TableCell className="r">{i.expectedRevenue ? fmt.money(i.expectedRevenue) : '–'}</TableCell><TableCell>{i.assignedTo?.name}</TableCell>
                  <TableCell className={next && new Date(next.dueAt) < new Date() ? 'overdue' : ''}>{next ? `${fmt.dateTime(next.dueAt)} · ${next.mode}` : <span className="muted">none</span>}</TableCell>
                  <TableCell><Badge value={i.status} /></TableCell>
                </TableRow>
              );
            })}
            {!list.data?.length && <TableRow><TableCell colSpan={10} className="muted">No inquiries here.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}

export default function InquiriesPage() {
  return <Suspense><Inquiries /></Suspense>;
}
