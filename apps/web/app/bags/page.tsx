'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

export default function Bags() {
  const router = useRouter();
  const bags = useApi<any[]>('/bags');
  const hubs = useApi<any[]>('/hubs');
  const [hubId, setHubId] = useState('');
  const [destination, setDestination] = useState('');
  const [sortingCode, setSortingCode] = useState('');
  const act = useAction();

  async function create(e: FormEvent) {
    e.preventDefault();
    const b = await act.run(() => api('/bags', { body: { hubId, destination: destination || undefined, sortingCode: sortingCode || undefined } }));
    if (b) router.push(`/bags/${b.id}`);
  }

  return (
    <Shell title="Bagging">
      <h1>Bagging</h1>
      {can('manifest:create') && (
        <form className="panel row" onSubmit={create}>
          <Label>Hub<NativeSelect value={hubId} onChange={(e) => setHubId(e.target.value)} required><option value="">Select…</option>{hubs.data?.map((h) => <option key={h.id} value={h.id}>{h.code} · {h.name}</option>)}</NativeSelect></Label>
          <Label>Destination<Input value={destination} onChange={(e) => setDestination(e.target.value.toUpperCase())} placeholder="SYD" /></Label>
          <Label>Sorting code<Input value={sortingCode} onChange={(e) => setSortingCode(e.target.value.toUpperCase())} placeholder="AU-1" /></Label>
          <Button type="submit" variant="primary" disabled={act.busy}>New bag</Button>
        </form>
      )}
      <ErrorBox error={act.error || bags.error} />
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>Bag</TableHead><TableHead>Hub</TableHead><TableHead>Destination</TableHead><TableHead className="r">AWBs</TableHead><TableHead className="r">Weight</TableHead><TableHead>Created</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {bags.data?.map((b) => (
              <TableRow key={b.id}>
                <TableCell><Link href={`/bags/${b.id}`}>{b.bagNo}</Link></TableCell><TableCell>{b.hub.code}</TableCell><TableCell>{b.destination}{b.sortingCode ? <span className="muted"> · {b.sortingCode}</span> : null}</TableCell>
                <TableCell className="r">{b._count.shipments}</TableCell><TableCell className="r">{b.weight ? Number(b.weight) : ''}</TableCell><TableCell>{fmt.dateTime(b.createdAt)}</TableCell><TableCell><Badge value={b.status} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
