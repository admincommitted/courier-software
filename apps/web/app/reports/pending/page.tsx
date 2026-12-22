'use client';

import Link from 'next/link';
import { useState } from 'react';
import ReportTabs from '@/components/ReportTabs';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { can, fmt, openFile } from '@/lib/api';
import { qs } from '@/lib/reports';

const AGES: [string, string][] = [['0-2', '#18a7a0'], ['3-5', '#0f5c8c'], ['6-10', '#c27c0e'], ['10+', '#b42318']];

export default function Pending() {
  const [f, setF] = useState({ hubId: '', minDays: '0' });
  const query = qs(f);
  const r = useApi<any>(`/reports/pending?${query}`);
  const hubs = useApi<any[]>('/hubs');
  const act = useAction();
  const d = r.data;
  return (
    <Shell title="Pending AWBs">
      <h1>Reports</h1>
      <ReportTabs />
      <Card className="row">
        <Label>Hub<NativeSelect value={f.hubId} onChange={(e) => setF({ ...f, hubId: e.target.value })}><option value="">All</option>{hubs.data?.map((h) => <option key={h.id} value={h.id}>{h.code} · {h.name}</option>)}</NativeSelect></Label>
        <Label>Booked at least<NativeSelect value={f.minDays} onChange={(e) => setF({ ...f, minDays: e.target.value })}>{['0', '1', '3', '5', '7', '10', '15', '30'].map((n) => <option key={n} value={n}>{n === '0' ? 'any time' : `${n} days ago`}</option>)}</NativeSelect></Label>
        <span className="muted">Not yet delivered, returned or cancelled.</span>
        <div className="spacer" />
        {can('reports:export') && <Button onClick={() => act.run(() => openFile(`/reports/pending.csv?${query}`, 'pending-awbs.csv'))}>Export CSV</Button>}
      </Card>
      <ErrorBox error={r.error || act.error} />
      {d && (
        <>
          <div className="tiles">
            <Card className="tile" style={{ ['--c' as any]: '#5b6b7d' }}><div className="muted">Total pending</div><div className="stat">{d.total}</div></Card>
            {AGES.map(([k, c]) => <Card key={k} className="tile" style={{ ['--c' as any]: c }}><div className="muted">{k} days old</div><div className="stat">{d.byAge[k]}</div></Card>)}
            {Object.entries(d.byStatus).map(([s, n]) => <Card key={s} className={`tile ${s}`}><div className="muted">{s.replace(/_/g, ' ')}</div><div className="stat">{n as number}</div></Card>)}
          </div>
          <Card>
            <Table>
              <TableHeader><TableRow><TableHead>Booked</TableHead><TableHead className="r">Age</TableHead><TableHead>AWB</TableHead><TableHead>Customer</TableHead><TableHead>Service</TableHead><TableHead>Hub</TableHead><TableHead>Destination</TableHead><TableHead>Status</TableHead><TableHead>Last update</TableHead></TableRow></TableHeader>
              <TableBody>
                {d.rows.map((s: any) => (
                  <TableRow key={s.id}>
                    <TableCell>{fmt.date(s.bookingDate)}</TableCell><TableCell className={`r ${s.ageDays > 10 ? 'neg' : ''}`}>{s.ageDays}d</TableCell><TableCell><Link href={`/shipments/${s.awbNo}`}>{s.awbNo}</Link></TableCell>
                    <TableCell>{s.customer.code} · {s.customer.name}</TableCell><TableCell>{s.service.code}</TableCell><TableCell>{s.hub?.code}</TableCell><TableCell>{[s.destCity, s.destCountry].filter(Boolean).join(', ')}</TableCell>
                    <TableCell><Badge value={s.status} /></TableCell><TableCell>{s.lastEvent ? <>{s.lastEvent.description}<div className="muted" style={{ fontSize: 12 }}>{fmt.dateTime(s.lastEvent.eventAt)}</div></> : '–'}</TableCell>
                  </TableRow>
                ))}
                {!d.rows.length && <TableRow><TableCell colSpan={9} className="muted">Nothing pending.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </Shell>
  );
}
