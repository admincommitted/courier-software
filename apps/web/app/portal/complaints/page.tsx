'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useState } from 'react';
import PortalShell from '@/components/PortalShell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea, useAction, useApi } from '@/components/ui';
import { api, fmt } from '@/lib/api';
import { TICKET_TYPES } from '@/lib/portal';

function Complaints() {
  const sp = useSearchParams();
  const router = useRouter();
  const list = useApi<any[]>('/portal/tickets');
  const [open, setOpen] = useState(!!sp.get('awb'));
  const [f, setF] = useState({ awbNo: sp.get('awb') ?? '', category: 'DELAY', priority: 'MEDIUM', subject: '', description: '', contactPhone: '' });
  const act = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ''));
    const r = await act.run(() => api('/portal/tickets', { body }));
    if (r) router.push(`/portal/complaints/${r.id}`);
  }

  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Complaints</h1>
        <div className="spacer" />
        {!open && <Button variant="primary" onClick={() => setOpen(true)}>Raise a complaint</Button>}
      </div>
      <ErrorBox error={act.error || list.error} />
      {open && (
        <form className="panel" onSubmit={submit}>
          <div className="grid4">
            <Label>AWB no.<Input value={f.awbNo} onChange={(e) => setF({ ...f, awbNo: e.target.value.toUpperCase() })} placeholder="If about a shipment" /></Label>
            <Label>Problem *<NativeSelect value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{TICKET_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Label>
            <Label>How urgent<NativeSelect value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}><option value="LOW">Low</option><option value="MEDIUM">Normal</option><option value="HIGH">Urgent</option></NativeSelect></Label>
            <Label>Call me on<Input value={f.contactPhone} onChange={(e) => setF({ ...f, contactPhone: e.target.value })} /></Label>
          </div>
          <div style={{ height: 8 }} />
          <Label>Subject *<Input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} required minLength={3} /></Label>
          <div style={{ height: 8 }} />
          <Label>Details<Textarea rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Label>
          <div className="row" style={{ marginTop: 12 }}>
            <div className="spacer" />
            <Button type="button" onClick={() => setOpen(false)}>Close</Button>
            <Button type="submit" variant="primary" disabled={act.busy}>{act.busy ? 'Sending…' : 'Submit complaint'}</Button>
          </div>
        </form>
      )}
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>Ticket</TableHead><TableHead>Opened</TableHead><TableHead>AWB</TableHead><TableHead>Problem</TableHead><TableHead>Subject</TableHead><TableHead>Handled by</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {list.data?.map((t) => (
              <TableRow key={t.id}>
                <TableCell><Link href={`/portal/complaints/${t.id}`}>{t.ticketNo}</Link></TableCell><TableCell>{fmt.dateTime(t.createdAt)}</TableCell><TableCell>{t.shipment?.awbNo}</TableCell>
                <TableCell>{TICKET_TYPES.find(([v]) => v === t.category)?.[1] ?? t.category}</TableCell><TableCell>{t.subject}</TableCell><TableCell>{t.handledBy ?? '–'}</TableCell><TableCell><Badge value={t.status} /></TableCell>
              </TableRow>
            ))}
            {list.data && !list.data.length && <TableRow><TableCell colSpan={7} className="muted">No complaints. Good news!</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}

export default function PortalComplaints() {
  return <PortalShell title="Complaints"><Suspense><Complaints /></Suspense></PortalShell>;
}
