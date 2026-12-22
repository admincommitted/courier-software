'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

const blank = () => ({ kind: 'CREDIT', customerId: '', invoiceId: '', noteDate: new Date().toISOString().slice(0, 10), taxableAmount: '', reason: '', category: '', awbNo: '' });

export default function Notes() {
  const list = useApi<any[]>('/notes');
  const customers = useApi<{ items: any[] }>('/customers?pageSize=500');
  const [f, setF] = useState(blank());
  const reasons = useApi<any[]>('/masters/note-reason/options');
  const [invoices, setInvoices] = useState<any[]>([]);
  const act = useAction();

  useEffect(() => {
    if (!f.customerId) return setInvoices([]);
    void api<any[]>(`/invoices?customerId=${f.customerId}&status=FINAL`).then(setInvoices).catch(() => setInvoices([]));
  }, [f.customerId]);

  const gst = Number(f.taxableAmount || 0) * 0.18;

  async function save(e: FormEvent) {
    e.preventDefault();
    const r = await act.run(() => api('/notes', { body: { ...f, invoiceId: f.invoiceId || undefined, taxableAmount: Number(f.taxableAmount), category: f.category || undefined, awbNo: f.awbNo.trim() || undefined } }));
    if (r) { setF(blank()); void list.reload(); }
  }
  async function cancel(id: string) {
    const reason = window.prompt('Reason for cancelling this note?');
    if (reason) { await act.run(() => api(`/notes/${id}/cancel`, { body: { reason } })); void list.reload(); }
  }

  return (
    <Shell title="Credit / debit notes">
      <h1>Credit / debit notes</h1>
      {can('accounts:create') && (
        <form className="panel" onSubmit={save}>
          <h2>New note</h2>
          <div className="row">
            <Label>Type<NativeSelect value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="CREDIT">Credit note (reduce amount)</option><option value="DEBIT">Debit note (extra charge)</option></NativeSelect></Label>
            <Label>Customer<NativeSelect value={f.customerId} onChange={(e) => setF({ ...f, customerId: e.target.value, invoiceId: '' })} required><option value="">Select…</option>{customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>
            <Label>Against invoice<NativeSelect value={f.invoiceId} onChange={(e) => setF({ ...f, invoiceId: e.target.value })}><option value="">— none —</option>{invoices.map((i) => <option key={i.id} value={i.id}>{i.invoiceNo} · ₹ {fmt.money(i.total)}</option>)}</NativeSelect></Label>
            <Label>Against AWB<Input value={f.awbNo} onChange={(e) => setF({ ...f, awbNo: e.target.value.toUpperCase() })} placeholder="AWB / forwarding no." style={{ width: 150 }} /></Label>
            <Label>Category<NativeSelect value={f.category} onChange={(e) => setF({ ...f, category: e.target.value, reason: f.reason || e.target.value })}><option value="">—</option>{(reasons.data ?? []).map((r: any) => <option key={r.id} value={r.name}>{r.name}</option>)}</NativeSelect></Label>
            <Label>Date<Input type="date" value={f.noteDate} onChange={(e) => setF({ ...f, noteDate: e.target.value })} required /></Label>
            <Label>Taxable amount<Input type="number" step="0.01" min="0.01" value={f.taxableAmount} onChange={(e) => setF({ ...f, taxableAmount: e.target.value })} required /></Label>
            <Label style={{ flex: 1, minWidth: 220 }}>Reason<Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} required minLength={3} placeholder="e.g. weight correction on CC00000012" /></Label>
          </div>
          <p className="muted">GST is added on top (about ₹ {fmt.money(gst)} at 18%); against an invoice it follows that invoice&apos;s CGST/SGST or IGST.</p>
          <ErrorBox error={act.error} />
          <Button type="submit" variant="primary" disabled={act.busy}>Save note</Button>
        </form>
      )}
      <Card>
        <ErrorBox error={list.error} />
        <Table>
          <TableHeader><TableRow><TableHead>Note</TableHead><TableHead>Type</TableHead><TableHead>Date</TableHead><TableHead>Customer</TableHead><TableHead>Note type</TableHead><TableHead>Invoice / AWB</TableHead><TableHead>Category</TableHead><TableHead>Reason</TableHead><TableHead className="r">Taxable</TableHead><TableHead className="r">GST</TableHead><TableHead className="r">Total</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {list.data?.map((n) => (
              <TableRow key={n.id}>
                <TableCell>{n.noteNo}</TableCell><TableCell><Badge value={n.kind === 'CREDIT' ? 'CREDIT_NOTE' : 'DEBIT_NOTE'} /></TableCell><TableCell>{fmt.date(n.noteDate)}</TableCell>
                <TableCell><Link href={`/accounts/ledger/${n.customerId}`}>{n.customer.name}</Link></TableCell><TableCell>{n.invoiceId ? 'Against invoice' : n.awbNo ? 'Against AWB' : 'General'}</TableCell><TableCell>{n.invoice?.invoiceNo ?? n.awbNo ?? '–'}</TableCell><TableCell>{n.category ?? ''}</TableCell><TableCell>{n.reason}</TableCell>
                <TableCell className="r">{fmt.money(n.taxableAmount)}</TableCell><TableCell className="r">{fmt.money(Number(n.cgst) + Number(n.sgst) + Number(n.igst))}</TableCell><TableCell className="r">{fmt.money(n.total)}</TableCell>
                <TableCell><Badge value={n.status} /></TableCell>
                <TableCell>{can('accounts:delete') && n.status === 'ACTIVE' && <Button variant="link" onClick={() => cancel(n.id)}>Cancel</Button>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
