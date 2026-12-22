'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

export default function DrsList() {
  const router = useRouter();
  const list = useApi<any[]>('/drs');
  const manager = can('drs:create');
  const hubs = useApi<any[]>(manager ? '/hubs' : null);
  const staff = useApi<any[]>(manager ? '/staff' : null);
  const [f, setF] = useState({ hubId: '', deliveryBoyId: '', date: new Date().toISOString().slice(0, 10), vehicleNo: '' });
  const act = useAction();

  async function create(e: FormEvent) {
    e.preventDefault();
    const r = await act.run(() => api('/drs', { body: { ...f, vehicleNo: f.vehicleNo || undefined } }));
    if (r) router.push(`/drs/${r.id}`);
  }

  return (
    <Shell title="Delivery run sheets">
      <h1>Delivery run sheets (DRS)</h1>
      <ErrorBox error={act.error || list.error} />
      {manager && (
        <form className="panel row" onSubmit={create}>
          <Label>Hub<NativeSelect value={f.hubId} onChange={(e) => setF({ ...f, hubId: e.target.value })} required><option value="">Select…</option>{hubs.data?.map((h) => <option key={h.id} value={h.id}>{h.code}</option>)}</NativeSelect></Label>
          <Label>Delivery person<NativeSelect value={f.deliveryBoyId} onChange={(e) => setF({ ...f, deliveryBoyId: e.target.value })} required><option value="">Select…</option>{staff.data?.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role.name})</option>)}</NativeSelect></Label>
          <Label>Date<Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required /></Label>
          <Label>Vehicle<Input value={f.vehicleNo} onChange={(e) => setF({ ...f, vehicleNo: e.target.value.toUpperCase() })} style={{ width: 130 }} /></Label>
          <Button type="submit" variant="primary" disabled={act.busy}>New DRS</Button>
        </form>
      )}
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>DRS</TableHead><TableHead>Date</TableHead><TableHead>Hub</TableHead><TableHead>Delivery person</TableHead><TableHead className="r">AWBs</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>{list.data?.map((d) => <TableRow key={d.id}><TableCell><Link href={`/drs/${d.id}`}>{d.drsNo}</Link></TableCell><TableCell>{fmt.date(d.date)}</TableCell><TableCell>{d.hub.code}</TableCell><TableCell>{d.deliveryBoy.name}</TableCell><TableCell className="r">{d._count.items}</TableCell><TableCell><Badge value={d.status} /></TableCell></TableRow>)}</TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
