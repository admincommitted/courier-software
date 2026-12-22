'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

const MODES = ['NEFT', 'UPI', 'CHEQUE', 'CASH', 'CARD', 'OTHER'];
const blank = () => ({ customerId: '', receiptDate: new Date().toISOString().slice(0, 10), amount: '', tdsAmount: '0', deductionAmount: '0', roundOff: '0', gatewayType: '', chequeDate: '', against: '', mode: 'NEFT', reference: '', notes: '', bankAccountId: '' });

export default function Receipts() {
  const banks = useApi<any[]>(can('accounts:view') ? '/bank-accounts' : null);
  const list = useApi<any[]>('/receipts');
  const customers = useApi<{ items: any[] }>('/customers?pageSize=500');
  const [f, setF] = useState(blank());
  const [alloc, setAlloc] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<any[]>([]);
  const act = useAction();

  useEffect(() => {
    setAlloc({});
    if (!f.customerId) return setOpen([]);
    void api(`/accounts/customers/${f.customerId}/outstanding`).then((o) => setOpen(o.rows[0]?.invoices ?? [])).catch(() => setOpen([]));
  }, [f.customerId]);

  const gross = Number(f.amount || 0) + Number(f.tdsAmount || 0) + Number(f.deductionAmount || 0) + Number(f.roundOff || 0);
  const allocated = Object.values(alloc).reduce((s, v) => s + Number(v || 0), 0);

  // Fill invoices oldest first with what was received.
  function autoAllocate() {
    let left = gross;
    const next: Record<string, string> = {};
    for (const i of open) {
      if (left <= 0) break;
      const take = Math.min(left, Number(i.outstanding));
      if (take > 0) next[i.id] = take.toFixed(2);
      left -= take;
    }
    setAlloc(next);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const allocations = Object.entries(alloc).filter(([, v]) => Number(v) > 0).map(([invoiceId, amount]) => ({ invoiceId, amount: Number(amount) }));
    const r = await act.run(() => api('/receipts', { body: { ...f, amount: Number(f.amount), tdsAmount: Number(f.tdsAmount || 0), deductionAmount: Number(f.deductionAmount || 0), roundOff: Number(f.roundOff || 0), gatewayType: f.gatewayType || undefined, chequeDate: f.chequeDate || undefined, against: f.against || undefined, reference: f.reference || undefined, notes: f.notes || undefined, bankAccountId: f.bankAccountId || undefined, allocations } }));
    if (r) { setF(blank()); void list.reload(); }
  }

  async function cancel(id: string) {
    const reason = window.prompt('Reason for cancelling this receipt (e.g. cheque bounced)?');
    if (reason) { await act.run(() => api(`/receipts/${id}/cancel`, { body: { reason } })); void list.reload(); }
  }

  return (
    <Shell title="Receipts">
      <h1>Receipts</h1>
      {can('accounts:create') && (
        <form className="panel" onSubmit={save}>
          <h2>New receipt</h2>
          <div className="row">
            <Label>Customer<NativeSelect value={f.customerId} onChange={(e) => setF({ ...f, customerId: e.target.value })} required><option value="">Select…</option>{customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>
            <Label>Date<Input type="date" value={f.receiptDate} onChange={(e) => setF({ ...f, receiptDate: e.target.value })} required /></Label>
            <Label>Amount received<Input type="number" step="0.01" min="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></Label>
            <Label>TDS deducted<Input type="number" step="0.01" min="0" value={f.tdsAmount} onChange={(e) => setF({ ...f, tdsAmount: e.target.value })} /></Label>
            <Label>Mode<NativeSelect value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}>{MODES.map((m) => <option key={m}>{m}</option>)}</NativeSelect></Label>
            <Label>Into account<NativeSelect value={f.bankAccountId} onChange={(e) => setF({ ...f, bankAccountId: e.target.value })}><option value="">—</option>{banks.data?.filter((b: any) => b.active).map((b: any) => <option key={b.id} value={b.id}>{b.companyCode} · {b.name} {b.accountNo}</option>)}</NativeSelect></Label>
            <Label>UTR / cheque no.<Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Label>
            <Label>Cheque date<Input type="date" value={f.chequeDate} onChange={(e) => setF({ ...f, chequeDate: e.target.value })} /></Label>
            <Label>Other deduction<Input type="number" step="0.01" min="0" value={f.deductionAmount} onChange={(e) => setF({ ...f, deductionAmount: e.target.value })} /></Label>
            <Label>Round off<Input type="number" step="0.01" min="-100" max="100" value={f.roundOff} onChange={(e) => setF({ ...f, roundOff: e.target.value })} /></Label>
            <Label>Gateway<NativeSelect value={f.gatewayType} onChange={(e) => setF({ ...f, gatewayType: e.target.value })}><option value="">—</option>{['RAZORPAY', 'PAYU', 'CCAVENUE', 'PAYTM', 'PHONEPE', 'OTHER'].map((g) => <option key={g}>{g}</option>)}</NativeSelect></Label>
            <Label>Include it<NativeSelect value={f.against} onChange={(e) => setF({ ...f, against: e.target.value })}>
              <option value="">Against invoices below</option><option value="OPENING_BALANCE">Against opening balance</option><option value="DEBIT_NOTE">Against debit note</option>
              <option value="UNBILLED">Against unbilled AWBs</option><option value="FUTURE_INVOICES">In future invoices</option><option value="FUTURE_DEBIT_NOTE">In future debit note</option>
            </NativeSelect></Label>
            <Label>Notes<Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Label>
          </div>
          {open.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div className="row" style={{ alignItems: 'center' }}>
                <b>Adjust against invoices</b><span className="muted">Allocated ₹ {fmt.money(allocated)} of ₹ {fmt.money(gross)} · rest stays on account</span>
                <div className="spacer" /><Button type="button" onClick={autoAllocate} disabled={!gross}>Auto (oldest first)</Button>
              </div>
              <Table>
                <TableHeader><TableRow><TableHead>Invoice</TableHead><TableHead>Date</TableHead><TableHead className="r">Outstanding</TableHead><TableHead className="r" style={{ width: 160 }}>Adjust</TableHead></TableRow></TableHeader>
                <TableBody>{open.map((i) => <TableRow key={i.id}><TableCell>{i.invoiceNo}</TableCell><TableCell>{fmt.date(i.invoiceDate)}</TableCell><TableCell className="r">{fmt.money(i.outstanding)}</TableCell><TableCell className="r"><Input type="number" step="0.01" min="0" max={Number(i.outstanding)} value={alloc[i.id] ?? ''} onChange={(e) => setAlloc({ ...alloc, [i.id]: e.target.value })} style={{ width: 140, textAlign: 'right' }} /></TableCell></TableRow>)}</TableBody>
              </Table>
            </div>
          )}
          <ErrorBox error={act.error} />
          <div className="row" style={{ marginTop: 12 }}><Button type="submit" variant="primary" disabled={act.busy || allocated > gross + 0.001}>Save receipt</Button></div>
        </form>
      )}
      <Card>
        <ErrorBox error={list.error} />
        <Table>
          <TableHeader><TableRow><TableHead>Receipt</TableHead><TableHead>Date</TableHead><TableHead>Customer</TableHead><TableHead>Mode</TableHead><TableHead>Reference</TableHead><TableHead className="r">Amount</TableHead><TableHead className="r">TDS</TableHead><TableHead className="r">Deduction</TableHead><TableHead className="r">Round off</TableHead><TableHead className="r">Total paid</TableHead><TableHead>Against</TableHead><TableHead className="r">Invoices</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {list.data?.map((r) => (
              <TableRow key={r.id}>
                <TableCell>{r.receiptNo}</TableCell><TableCell>{fmt.date(r.receiptDate)}</TableCell><TableCell><Link href={`/accounts/ledger/${r.customerId}`}>{r.customer.name}</Link></TableCell><TableCell>{r.mode}</TableCell><TableCell>{r.reference}</TableCell>
                <TableCell className="r">{fmt.money(r.amount)}</TableCell><TableCell className="r">{fmt.money(r.tdsAmount)}</TableCell><TableCell className="r">{fmt.money(r.deductionAmount)}</TableCell><TableCell className="r">{fmt.money(r.roundOff)}</TableCell>
                <TableCell className="r">{fmt.money(Number(r.amount) + Number(r.tdsAmount) + Number(r.deductionAmount ?? 0) + Number(r.roundOff ?? 0))}</TableCell><TableCell>{r.against ? r.against.replace(/_/g, ' ').toLowerCase() : ''}</TableCell><TableCell className="r">{r._count.allocations}</TableCell><TableCell><Badge value={r.status} /></TableCell>
                <TableCell>{can('accounts:delete') && r.status === 'ACTIVE' && <Button variant="link" onClick={() => cancel(r.id)}>Cancel</Button>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
