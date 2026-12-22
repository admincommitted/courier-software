'use client';

import Link from 'next/link';
import { useState } from 'react';
import Shell from '@/components/Shell';
import {
  Alert, Badge, Card, ErrorBox, Label, NativeSelect,
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useApi,
} from '@/components/ui';
import { fmt } from '@/lib/api';

const LABEL: Record<string, string> = { CREATED: 'Not finished', PAID: 'Paid', FAILED: 'Failed' };

/** One total tile (caption + big number). */
function Kpi({ className, label, children }: { className?: string; label: string; children: React.ReactNode }) {
  return <Card className={className ? `kpi ${className}` : 'kpi'}><span className="muted">{label}</span><b>{children}</b></Card>;
}

/** Office: wallet recharges customers paid online from the portal. */
export default function OnlinePayments() {
  const [status, setStatus] = useState('');
  const st = useApi<any>('/online-payments/status');
  const r = useApi<any[]>(`/online-payments${status ? `?status=${status}` : ''}`);
  const paid = (r.data ?? []).filter((x) => x.status === 'PAID').reduce((s, x) => s + Number(x.amount), 0);
  return (
    <Shell title="Online payments">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Online wallet payments</h1>
        <div className="spacer" />
        <Label>Status<NativeSelect value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option><option value="PAID">Paid</option><option value="FAILED">Failed</option><option value="CREATED">Not finished</option></NativeSelect></Label>
      </div>
      <ErrorBox error={r.error || st.error} />
      {st.data && (
        <Alert variant={st.data.enabled ? 'notice' : 'warn'}>
          {!st.data.enabled ? 'Online payment is off: add the Razorpay keys on the server (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET).'
            : st.data.testMode ? 'Test mode: customers see a test payment screen and no real money moves. Add the Razorpay keys on the server to go live.'
              : 'Razorpay is live. Payments are added to the wallet as soon as they go through.'}
        </Alert>
      )}
      <div className="grid3" style={{ marginBottom: 16 }}>
        <Kpi className="wallet-bal" label="Paid online (shown below)">₹ {fmt.money(paid)}</Kpi>
        <Kpi label="Payments">{r.data?.length ?? 0}</Kpi>
        <Kpi className="warn-top" label="Failed / not finished">{(r.data ?? []).filter((x) => x.status !== 'PAID').length}</Kpi>
      </div>
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>Started</TableHead><TableHead>Customer</TableHead><TableHead className="r">Amount</TableHead><TableHead>Status</TableHead><TableHead>Gateway</TableHead><TableHead>Order / payment id</TableHead><TableHead>Paid at</TableHead><TableHead>Note</TableHead></TableRow></TableHeader>
          <TableBody>
            {r.data?.map((p) => (
              <TableRow key={p.id}>
                <TableCell>{fmt.dateTime(p.createdAt)}</TableCell>
                <TableCell>{p.customer ? <Link href={`/wallet/${p.customerId}`}>{p.customer.code} · {p.customer.name}</Link> : ''}</TableCell>
                <TableCell className="r"><b>₹ {fmt.money(p.amount)}</b></TableCell>
                <TableCell><Badge value={p.status}>{LABEL[p.status]}</Badge></TableCell>
                <TableCell>{p.gateway === 'test' ? 'Test' : 'Razorpay'}</TableCell>
                <TableCell style={{ fontSize: 12 }}>{p.orderId}{p.paymentId && <div className="muted">{p.paymentId}</div>}</TableCell>
                <TableCell>{p.paidAt ? fmt.dateTime(p.paidAt) : ''}</TableCell>
                <TableCell>{p.error ?? ''}</TableCell>
              </TableRow>
            ))}
            {r.data && !r.data.length && <TableRow><TableCell colSpan={8} className="muted">No online payments yet.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
