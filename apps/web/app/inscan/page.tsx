'use client';

import Link from 'next/link';
import { FormEvent, useRef, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction } from '@/components/ui';
import { api } from '@/lib/api';

export default function InScan() {
  const [awbNo, setAwbNo] = useState('');
  const [weight, setWeight] = useState('');
  const [done, setDone] = useState<any[]>([]);
  const act = useAction();
  const ref = useRef<HTMLInputElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = await act.run(() => api('/shipments/inscan', { body: { awbNo: awbNo.trim(), weight: weight ? Number(weight) : undefined } }));
    if (r) setDone([r, ...done]);
    setAwbNo('');
    setWeight('');
    ref.current?.focus();
  }

  return (
    <Shell title="In-scan">
      <h1>Hub in-scan</h1>
      <form className="panel row scan" onSubmit={submit}>
        <Label>Scan / type AWB<Input ref={ref} autoFocus value={awbNo} onChange={(e) => setAwbNo(e.target.value.toUpperCase())} required /></Label>
        <Label>Scale weight (kg, optional)<Input type="number" step="0.01" min="0" value={weight} onChange={(e) => setWeight(e.target.value)} style={{ width: 160 }} /></Label>
        <Button type="submit" variant="primary" disabled={act.busy}>In-scan</Button>
      </form>
      <p className="muted">If the scale weight is higher than booked, the AWB is re-rated automatically (until it is invoiced).</p>
      <ErrorBox error={act.error} />
      <Card>
        <h2>Scanned this session ({done.length})</h2>
        <Table>
          <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Customer</TableHead><TableHead>Dest.</TableHead><TableHead className="r">Booked wt</TableHead><TableHead className="r">Scale wt</TableHead><TableHead className="r">Chg wt</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {done.map((s) => (
              <TableRow key={s.id}>
                <TableCell><Link href={`/shipments/${s.awbNo}`}>{s.awbNo}</Link></TableCell>
                <TableCell>{s.customer.code}</TableCell><TableCell>{s.destCountry}</TableCell>
                <TableCell className="r">{Number(s.actualWeight)}</TableCell><TableCell className="r">{s.inScanWeight ? Number(s.inScanWeight) : '–'}</TableCell><TableCell className="r">{Number(s.chargeableWeight)}</TableCell>
                <TableCell><Badge value={s.status} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
