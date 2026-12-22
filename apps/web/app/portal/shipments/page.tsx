'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import PortalShell from '@/components/PortalShell';
import { Badge, Button, ButtonLink, Card, ErrorBox, Input, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useApi } from '@/components/ui';
import { fmt } from '@/lib/api';

const STATUSES = ['BOOKED', 'PICKED_UP', 'IN_SCANNED', 'BAGGED', 'MANIFESTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RTO', 'ON_HOLD', 'CANCELLED'];

function List() {
  const sp = useSearchParams();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(sp.get('status') ?? '');
  const [page, setPage] = useState(1);
  const qs = new URLSearchParams({ page: String(page), pageSize: '50', ...(q ? { q } : {}), ...(status ? { status } : {}) });
  const list = useApi<{ items: any[]; total: number; pageSize: number }>(`/portal/shipments?${qs}`);
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>My shipments</h1>
        <Input placeholder="AWB, reference or consignee" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} style={{ width: 260 }} />
        <NativeSelect value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
        </NativeSelect>
        <div className="spacer" />
        <ButtonLink href="/portal/book" look="btn" variant="primary">Book a shipment</ButtonLink>
      </div>
      <ErrorBox error={list.error} />
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Date</TableHead><TableHead>Reference</TableHead><TableHead>Consignee</TableHead><TableHead>Destination</TableHead><TableHead>Service</TableHead><TableHead className="r">Pcs</TableHead><TableHead className="r">Chg Wt</TableHead><TableHead className="r">Amount</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {list.data?.items.map((s) => (
              <TableRow key={s.id}>
                <TableCell><Link href={`/portal/shipments/${s.awbNo}`}>{s.awbNo}</Link></TableCell><TableCell>{fmt.date(s.bookingDate)}</TableCell><TableCell>{s.referenceNo}</TableCell>
                <TableCell>{s.consignee?.name}</TableCell><TableCell>{s.destCity}, {s.destCountry}</TableCell><TableCell>{s.service?.name}</TableCell>
                <TableCell className="r">{s.pieces}</TableCell><TableCell className="r">{Number(s.chargeableWeight)}</TableCell><TableCell className="r">{s.taxableAmount == null ? '' : fmt.money(s.taxableAmount)}</TableCell><TableCell><Badge value={s.status} /></TableCell>
              </TableRow>
            ))}
            {list.data && !list.data.items.length && <TableRow><TableCell colSpan={10} className="muted">No shipments found.</TableCell></TableRow>}
          </TableBody>
        </Table>
        {pages > 1 && (
          <div className="row" style={{ marginTop: 10 }}>
            <span className="muted">{list.data?.total} shipments</span><div className="spacer" />
            <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <span>Page {page} of {pages}</span>
            <Button disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        )}
      </Card>
    </>
  );
}

export default function PortalShipments() {
  return <PortalShell title="My shipments"><Suspense><List /></Suspense></PortalShell>;
}
