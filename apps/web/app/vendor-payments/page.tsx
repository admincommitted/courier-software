'use client';

import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import {
  Badge, Button, Card, ErrorBox, Input, Label, NativeSelect,
  Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow, useAction, useApi,
} from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

const MODES = ['NEFT', 'UPI', 'CHEQUE', 'CASH', 'CARD', 'OTHER'];
const blank = () => ({ vendorId: '', companyId: '', paymentDate: new Date().toISOString().slice(0, 10), amount: '', tdsAmount: '0', mode: 'NEFT', reference: '', notes: '', bankAccountId: '' });

/** Vendor dropdown options (used by the payment form and the statement picker). */
function VendorOptions({ vendors }: { vendors?: any[] | null }) {
  return <><option value="">Select…</option>{vendors?.map((v) => <option key={v.id} value={v.id}>{v.code} · {v.name}</option>)}</>;
}

export default function VendorPayments() {
  const banks = useApi<any[]>(can('accounts:view') ? '/bank-accounts' : null);
  const list = useApi<any[]>('/vendor-payments');
  const vendors = useApi<any[]>('/vendors');
  const companies = useApi<any[]>(can('companies:view') ? '/companies' : null);
  const [f, setF] = useState(blank());
  const [vendorId, setVendorId] = useState(() => (typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('vendor') ?? ''));
  const ledger = useApi<any>(vendorId ? `/vendors/${vendorId}/ledger` : null);
  const act = useAction();

  async function save(e: FormEvent) {
    e.preventDefault();
    const r = await act.run(() => api('/vendor-payments', { body: { ...f, amount: Number(f.amount), tdsAmount: Number(f.tdsAmount || 0), reference: f.reference || undefined, notes: f.notes || undefined, bankAccountId: f.bankAccountId || undefined } }));
    if (r) { setF(blank()); void list.reload(); void ledger.reload(); }
  }
  async function cancel(id: string) {
    const reason = window.prompt('Reason for cancelling this payment?');
    if (reason) { await act.run(() => api(`/vendor-payments/${id}/cancel`, { body: { reason } })); void list.reload(); void ledger.reload(); }
  }

  return (
    <Shell title="Vendor payments">
      <h1>Vendor payments</h1>
      {can('purchase:create') && (
        <form className="panel" onSubmit={save}>
          <h2>Record a payment</h2>
          <div className="row">
            <Label>Vendor<NativeSelect value={f.vendorId} onChange={(e) => { setF({ ...f, vendorId: e.target.value }); setVendorId(e.target.value); }} required><VendorOptions vendors={vendors.data} /></NativeSelect></Label>
            <Label>Paid from<NativeSelect value={f.companyId} onChange={(e) => setF({ ...f, companyId: e.target.value })} required><option value="">Select…</option>{companies.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Label>
            <Label>Date<Input type="date" value={f.paymentDate} onChange={(e) => setF({ ...f, paymentDate: e.target.value })} required /></Label>
            <Label>Amount paid<Input type="number" step="0.01" min="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></Label>
            <Label>TDS deducted<Input type="number" step="0.01" min="0" value={f.tdsAmount} onChange={(e) => setF({ ...f, tdsAmount: e.target.value })} /></Label>
            <Label>Mode<NativeSelect value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}>{MODES.map((m) => <option key={m}>{m}</option>)}</NativeSelect></Label>
            <Label>From account<NativeSelect value={f.bankAccountId} onChange={(e) => setF({ ...f, bankAccountId: e.target.value })}><option value="">—</option>{banks.data?.filter((b: any) => b.active).map((b: any) => <option key={b.id} value={b.id}>{b.companyCode} · {b.name} {b.accountNo}</option>)}</NativeSelect></Label>
            <Label>UTR / cheque no.<Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Label>
          </div>
          <ErrorBox error={act.error} />
          <div className="row" style={{ marginTop: 12 }}><Button type="submit" variant="primary" disabled={act.busy}>Save payment</Button></div>
        </form>
      )}
      <Card>
        <div className="row" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Vendor statement</h2><div className="spacer" />
          <Label>Vendor<NativeSelect value={vendorId} onChange={(e) => setVendorId(e.target.value)}><VendorOptions vendors={vendors.data} /></NativeSelect></Label>
        </div>
        {ledger.data && (
          <Table>
            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Type</TableHead><TableHead>Ref</TableHead><TableHead>Narration</TableHead><TableHead className="r">Paid</TableHead><TableHead className="r">Billed</TableHead><TableHead className="r">Balance</TableHead></TableRow></TableHeader>
            <TableBody>{ledger.data.rows.map((r: any) => <TableRow key={r.type + r.id}><TableCell>{fmt.date(r.date)}</TableCell><TableCell><Badge value={r.type} /></TableCell><TableCell>{r.ref}</TableCell><TableCell>{r.narration}</TableCell><TableCell className="r">{Number(r.debit) ? fmt.money(r.debit) : ''}</TableCell><TableCell className="r">{Number(r.credit) ? fmt.money(r.credit) : ''}</TableCell><TableCell className="r">{fmt.money(r.balance)}</TableCell></TableRow>)}</TableBody>
            <TableFooter><TableRow><TableCell colSpan={6}>We owe {ledger.data.vendor.name}</TableCell><TableCell className="r">₹ {fmt.money(ledger.data.payable)}</TableCell></TableRow></TableFooter>
          </Table>
        )}
      </Card>
      <Card>
        <ErrorBox error={list.error} />
        <Table>
          <TableHeader><TableRow><TableHead>Payment</TableHead><TableHead>Date</TableHead><TableHead>Vendor</TableHead><TableHead>Mode</TableHead><TableHead>Reference</TableHead><TableHead className="r">Amount</TableHead><TableHead className="r">TDS</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {list.data?.map((p) => (
              <TableRow key={p.id}>
                <TableCell>{p.paymentNo}</TableCell><TableCell>{fmt.date(p.paymentDate)}</TableCell><TableCell>{p.vendor.name}</TableCell><TableCell>{p.mode}</TableCell><TableCell>{p.reference}</TableCell>
                <TableCell className="r">{fmt.money(p.amount)}</TableCell><TableCell className="r">{fmt.money(p.tdsAmount)}</TableCell><TableCell><Badge value={p.status} /></TableCell>
                <TableCell>{can('purchase:delete') && p.status === 'ACTIVE' && <Button variant="link" onClick={() => cancel(p.id)}>Cancel</Button>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
