'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, ButtonLink, Card, ErrorBox, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

const TABS: [string, string][] = [['Today', 'today'], ['Missed', 'overdue'], ['Upcoming', 'upcoming'], ['Done', 'done']];

function FollowUps() {
  const sp = useSearchParams();
  const when = sp.get('when') ?? 'today';
  const mine = sp.get('all') !== 'true';
  const list = useApi<any[]>(`/follow-ups?when=${when}${mine ? '&mine=true' : ''}`);
  const act = useAction();

  async function done(id: string) {
    const outcome = window.prompt('What happened on this follow-up?');
    if (outcome) { await act.run(() => api(`/follow-ups/${id}/done`, { body: { outcome } })); void list.reload(); }
  }

  return (
    <Shell title="Follow-ups">
      <h1>Follow-ups</h1>
      <Card>
        <div className="row" style={{ marginBottom: 10 }}>
          {TABS.map(([l, v]) => <ButtonLink key={v} variant={when === v ? 'on' : 'default'} href={`/follow-ups?when=${v}${mine ? '' : '&all=true'}`}>{l}</ButtonLink>)}
          <div className="spacer" />
          {can('crm:update') && <ButtonLink href={`/follow-ups?when=${when}${mine ? '&all=true' : ''}`}>{mine ? 'Show everyone' : 'Only mine'}</ButtonLink>}
        </div>
        <ErrorBox error={list.error ?? act.error} />
        <Table>
          <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Mode</TableHead><TableHead>About</TableHead><TableHead>Phone</TableHead><TableHead>Purpose</TableHead><TableHead>Outcome</TableHead>{!mine && <TableHead>Staff</TableHead>}<TableHead /></TableRow></TableHeader>
          <TableBody>
            {list.data?.map((f) => (
              <TableRow key={f.id}>
                <TableCell className={f.overdue ? 'overdue' : ''}>{fmt.dateTime(f.dueAt)}</TableCell><TableCell>{f.mode}</TableCell>
                <TableCell>
                  {f.inquiry ? <Link href={`/inquiries/${f.inquiry.id}`}>{f.inquiry.companyName}</Link> : f.ticket ? <Link href={`/tickets/${f.ticket.id}`}>{f.ticket.ticketNo} · {f.ticket.subject}</Link> : f.customer ? `${f.customer.code} · ${f.customer.name}` : '–'}
                  {f.inquiry && <> <Badge value={f.inquiry.status} /></>}
                </TableCell>
                <TableCell>{f.inquiry?.phone ?? f.customer?.phone ?? ''}</TableCell><TableCell>{f.purpose}</TableCell><TableCell>{f.outcome ?? ''}</TableCell>
                {!mine && <TableCell>{f.assignedTo.name}</TableCell>}
                <TableCell>{!f.doneAt && <Button variant="link" onClick={() => done(f.id)}>Mark done</Button>}</TableCell>
              </TableRow>
            ))}
            {!list.data?.length && <TableRow><TableCell colSpan={8} className="muted">Nothing here.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}

export default function FollowUpsPage() {
  return <Suspense><FollowUps /></Suspense>;
}
