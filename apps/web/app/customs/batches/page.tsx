'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, ButtonLink, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

export default function CustomsBatches() {
  const router = useRouter();
  const list = useApi<any[]>('/customs/batches');
  const manifests = useApi<any[]>(can('manifest:view') && can('customs:create') ? '/manifests' : null);
  const [f, setF] = useState({ manifestId: '', direction: 'EXPORT', port: '' });
  const act = useAction();

  async function fromManifest(e: FormEvent) {
    e.preventDefault();
    const b = await act.run(() => api('/customs/batches', { body: { manifestId: f.manifestId, direction: f.direction, port: f.port || undefined } }));
    if (b) router.push(`/customs/batches/${(b as any).id}`);
  }

  return (
    <Shell title="Customs batches">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Customs filing batches</h1>
        <div className="spacer" />
        <ButtonLink href="/customs">CSB / CBE worklist</ButtonLink>
      </div>
      <ErrorBox error={act.error || list.error} />
      {manifests.data && (
        <form className="panel" onSubmit={fromManifest}>
          <h3 className="sec-title">New batch from a manifest</h3>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <Label>Manifest<NativeSelect required value={f.manifestId} onChange={(e) => setF({ ...f, manifestId: e.target.value })} style={{ minWidth: 280 }}>
              <option value="">Pick a manifest</option>
              {manifests.data.map((m) => <option key={m.id} value={m.id}>{m.manifestNo} · {m.vendor?.code} · {m.mawbNo || 'no MAWB'} · {fmt.date(m.departureAt || m.createdAt)}</option>)}
            </NativeSelect></Label>
            <Label>Direction<NativeSelect value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value })}><option value="EXPORT">Export (CSB)</option><option value="IMPORT">Import (CBE)</option></NativeSelect></Label>
            <Label>Port code<Input value={f.port} placeholder="from settings" onChange={(e) => setF({ ...f, port: e.target.value })} style={{ width: 120 }} /></Label>
            <Button type="submit" variant="primary" disabled={act.busy}>Create batch</Button>
          </div>
          <p className="muted" style={{ margin: '8px 0 0' }}>Every AWB in the manifest must be “Ready to file”. MAWB, flight and date come from the manifest. You can also pick AWBs on the worklist.</p>
        </form>
      )}
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>Batch</TableHead><TableHead>Created</TableHead><TableHead>Type</TableHead><TableHead>Port</TableHead><TableHead>MAWB</TableHead><TableHead>Flight</TableHead><TableHead className="r">AWBs</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {list.data?.map((b) => (
              <TableRow key={b.id}>
                <TableCell><Link href={`/customs/batches/${b.id}`}>{b.batchNo}</Link></TableCell>
                <TableCell>{fmt.dateTime(b.createdAt)}</TableCell>
                <TableCell>{b.direction === 'EXPORT' ? 'Export · CSB' : 'Import · CBE'}</TableCell>
                <TableCell>{b.port}</TableCell>
                <TableCell>{b.mawbNo}</TableCell>
                <TableCell>{[b.flightNo, fmt.date(b.flightDate)].filter(Boolean).join(' · ')}</TableCell>
                <TableCell className="r">{b._count.entries}</TableCell>
                <TableCell><Badge value={b.status} /></TableCell>
              </TableRow>
            ))}
            {list.data && !list.data.length && <TableRow><TableCell colSpan={8} className="muted">No batches yet.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
