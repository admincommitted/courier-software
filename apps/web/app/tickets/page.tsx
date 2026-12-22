'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, ButtonLink, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';
import { CATEGORIES, PRIORITIES } from '@/lib/crm';

const VIEWS: [string, string][] = [['Open', 'status=OPEN,IN_PROGRESS,WAITING_CUSTOMER'], ['Mine', 'mine=true&status=OPEN,IN_PROGRESS,WAITING_CUSTOMER'], ['Past SLA', 'overdue=true'], ['Unassigned', 'unassigned=true&status=OPEN,IN_PROGRESS,WAITING_CUSTOMER'], ['Resolved', 'status=RESOLVED,CLOSED'], ['All', '']];

function Tickets() {
  const router = useRouter();
  const sp = useSearchParams();
  const awb = sp.get('awb') ?? '';
  const filter = new URLSearchParams(sp.toString());
  filter.delete('awb');
  const qs = filter.toString() || VIEWS[0][1];
  const list = useApi<any[]>(`/tickets?${qs}`);
  const customers = useApi<{ items: any[] }>(can('customers:view') ? '/customers?pageSize=500' : null);
  const staff = useApi<any[]>('/staff');
  const [open, setOpen] = useState(!!awb);
  const [f, setF] = useState({ awbNo: awb, customerId: '', category: 'DELAY', priority: 'MEDIUM', subject: '', description: '', contactName: '', contactPhone: '', assignedToId: '' });
  const act = useAction();

  async function save(e: FormEvent) {
    e.preventDefault();
    const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ''));
    const r = await act.run(() => api('/tickets', { body }));
    if (r) router.push(`/tickets/${r.id}`);
  }

  return (
    <Shell title="Complaints">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Complaints</h1>
        <div className="spacer" />
        {can('crm:create') && <Button variant="primary" onClick={() => setOpen(!open)}>{open ? 'Close form' : 'New complaint'}</Button>}
      </div>
      {open && (
        <form className="panel" onSubmit={save}>
          <h2>New complaint</h2>
          <div className="row">
            <Label>AWB / forwarding no.<Input value={f.awbNo} onChange={(e) => setF({ ...f, awbNo: e.target.value })} placeholder="optional" /></Label>
            {!f.awbNo && <Label>Customer<NativeSelect value={f.customerId} onChange={(e) => setF({ ...f, customerId: e.target.value })}><option value="">— walk-in / unknown —</option>{customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>}
            <Label>Type<NativeSelect value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}</NativeSelect></Label>
            <Label>Priority<NativeSelect value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>{PRIORITIES.map((c) => <option key={c}>{c}</option>)}</NativeSelect></Label>
            <Label>Assign to<NativeSelect value={f.assignedToId} onChange={(e) => setF({ ...f, assignedToId: e.target.value })}><option value="">— later —</option>{staff.data?.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role.name})</option>)}</NativeSelect></Label>
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <Label style={{ flex: 2, minWidth: 260 }}>Subject<Input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} required minLength={3} /></Label>
            <Label>Caller name<Input value={f.contactName} onChange={(e) => setF({ ...f, contactName: e.target.value })} /></Label>
            <Label>Caller phone<Input value={f.contactPhone} onChange={(e) => setF({ ...f, contactPhone: e.target.value })} /></Label>
          </div>
          <Label style={{ marginTop: 8 }}>Details<Textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Label>
          <ErrorBox error={act.error} />
          <div className="row" style={{ marginTop: 8 }}><Button type="submit" variant="primary" disabled={act.busy}>Open complaint</Button><span className="muted">SLA: urgent 4h · high 24h · medium 48h · low 72h</span></div>
        </form>
      )}
      <Card>
        <div className="row" style={{ marginBottom: 10 }}>
          {VIEWS.map(([label, v]) => <ButtonLink key={label} variant={qs === v || (!filter.toString() && v === VIEWS[0][1]) ? 'on' : 'default'} href={`/tickets${v ? '?' + v : '?'}`}>{label}</ButtonLink>)}
        </div>
        <ErrorBox error={list.error} />
        <Table>
          <TableHeader><TableRow><TableHead>Ticket</TableHead><TableHead>Opened</TableHead><TableHead>Customer</TableHead><TableHead>AWB</TableHead><TableHead>Type</TableHead><TableHead>Subject</TableHead><TableHead>Priority</TableHead><TableHead>Assigned</TableHead><TableHead>Due</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {list.data?.map((t) => (
              <TableRow key={t.id}>
                <TableCell><Link href={`/tickets/${t.id}`}>{t.ticketNo}</Link></TableCell><TableCell>{fmt.date(t.createdAt)}</TableCell><TableCell>{t.customer?.name ?? '–'}</TableCell>
                <TableCell>{t.shipment ? <Link href={`/shipments/${t.shipment.awbNo}`}>{t.shipment.awbNo}</Link> : '–'}</TableCell>
                <TableCell>{t.category.replace(/_/g, ' ')}</TableCell><TableCell>{t.subject}</TableCell><TableCell><Badge value={t.priority} /></TableCell><TableCell>{t.assignedTo?.name ?? <span className="muted">unassigned</span>}</TableCell>
                <TableCell className={t.overdue ? 'overdue' : ''}>{fmt.dateTime(t.dueAt)}</TableCell><TableCell><Badge value={t.status} /></TableCell>
              </TableRow>
            ))}
            {!list.data?.length && <TableRow><TableCell colSpan={10} className="muted">No complaints here.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}

export default function TicketsPage() {
  return <Suspense><Tickets /></Suspense>;
}
